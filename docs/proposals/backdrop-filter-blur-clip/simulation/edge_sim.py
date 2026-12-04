
import json, sys
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from PIL import Image, ImageDraw, ImageFont

W, H, R = 320, 200, 32.0      # card size and corner radius, CSS px
BW = 120                      # band width
SIGMA = 12.0                  # blur(12px) = Gaussian standard deviation 12px
SS = 4                        # supersampling for edge coverage

def rrect_coverage(w, h, r):
    """Antialiased coverage of a w x h rounded rect, per pixel."""
    o = (np.arange(SS) + 0.5) / SS
    ys = (np.arange(h)[:, None] + o[None, :]).reshape(-1)
    xs = (np.arange(w)[:, None] + o[None, :]).reshape(-1)
    X, Y = np.meshgrid(xs, ys)
    cx = np.clip(X, r, w - r); cy = np.clip(Y, r, h - r)
    inside = ((X - cx) ** 2 + (Y - cy) ** 2) <= r * r
    return inside.reshape(h, SS, w, SS).mean(axis=(1, 3))

COV = rrect_coverage(W, H, R)          # card clip coverage
PX = np.stack(np.meshgrid(np.arange(BW) + 0.5, np.arange(H) + 0.5), -1)  # pixel centres in band (x, y)

def reflect_points(px):
    """Mirror each point outside the rounded corners back across the curve, along the radius."""
    x, y = px[..., 0].copy(), px[..., 1].copy()
    for cy in (R, H - R):
        cx = R
        in_corner = (x < cx) & ((y < cy) if cy == R else (y > cy))
        dx, dy = x - cx, y - cy
        d = np.hypot(dx, dy)
        out = in_corner & (d > R)
        k = np.where(out, (2 * R - d) / np.maximum(d, 1e-6), 1.0)
        x = np.where(out, cx + dx * k, x); y = np.where(out, cy + dy * k, y)
    return x, y

def nearest_points(px):
    x, y = px[..., 0].copy(), px[..., 1].copy()
    for cy in (R, H - R):
        cx = R
        in_corner = (x < cx) & ((y < cy) if cy == R else (y > cy))
        dx, dy = x - cx, y - cy
        d = np.hypot(dx, dy)
        out = in_corner & (d > R - 0.5)
        k = np.where(out, (R - 0.5) / np.maximum(d, 1e-6), 1.0)
        x = np.where(out, cx + dx * k, x); y = np.where(out, cy + dy * k, y)
    return x, y

def sample(img, x, y):
    # img is the full scene backdrop (H x W x 3) in card coordinates
    return np.stack([map_coordinates(img[..., c], [y - 0.5, x - 0.5], order=1, mode='nearest') for c in range(3)], -1)

def blur(a):
    return gaussian_filter(a, sigma=(SIGMA, SIGMA, 0) if a.ndim == 3 else SIGMA, mode='reflect', truncate=4.0)

def band_pass(scene_in_card, page_rgb, method):
    """Return the card after one blurred band, card pixels only. scene_in_card: what is painted
    inside the card's bounding box before the band (card content where COV>0, page elsewhere)."""
    backdrop = scene_in_card  # backdrop root image over the band's bounding box
    I = backdrop[:, :BW]
    M = COV[:, :BW][..., None]
    if method == 'bbox_mirror':           # what Chromium does today
        T = blur(I)
    elif method == 'transparent':          # erase outside the clip, blur, composite over
        Pc = blur(I * M); Pa = blur(M)
        T = Pc + (1 - Pa) * I
    elif method == 'normalized':           # blur only the pixels inside the clip, renormalised
        T = blur(I * M) / np.maximum(blur(M), 1e-6)
    elif method == 'curved_mirror':
        rx, ry = reflect_points(PX)
        E = M * I + (1 - M) * sample(backdrop, rx, ry)
        T = blur(E)
    elif method == 'clamp':
        nx, ny = nearest_points(PX)
        E = M * I + (1 - M) * sample(backdrop, nx, ny)
        T = blur(E)
    out = backdrop.copy()
    out[:, :BW] = T
    return out

def compose_visible(card_img, page_rgb):
    page = np.ones_like(card_img) * np.array(page_rgb, float)
    c = COV[..., None]
    return c * card_img + (1 - c) * page

def run(card_content, page_rgb, method, passes=1):
    page = np.ones_like(card_content) * np.array(page_rgb, float)
    c = COV[..., None]
    img = c * card_content + (1 - c) * page   # backdrop: card painted, page around its corners
    for _ in range(passes):
        out = band_pass(img, page_rgb, method)
        img = c * out + (1 - c) * page          # card clip applies to the band's output
    return img

methods = ['bbox_mirror', 'transparent', 'normalized', 'curved_mirror', 'clamp']
white = np.ones((H, W, 3)) * 255.0
numbers = {m: {'one_band_12_12': round(float(run(white, (0, 0, 0), m)[12, 12, 0]), 1),
               'five_bands_12_12': round(float(run(white, (0, 0, 0), m, 5)[12, 12, 0]), 1),
               'one_band_6_40': round(float(run(white, (0, 0, 0), m)[40, 6, 0]), 1)} for m in methods}

# textured card: soft colour field, bold stripes, and thin dark lines standing in for text near the corner
yy, xx = np.mgrid[0:H, 0:W].astype(float)
tex = np.stack([200 + 55 * np.sin(xx / 23), 150 + 80 * np.cos(yy / 17), 230 - 60 * np.sin((xx + yy) / 31)], -1)
stripes = ((xx + 2 * yy) // 14) % 4 == 0
tex[stripes] = [30, 90, 220]
for k in range(6):
    tex[(np.abs(yy - (10 + 9 * k)) < 1.0) & (xx > 8) & (xx < 100)] = [20, 20, 20]
tex = np.clip(tex, 0, 255)
scale = 4
crop = (0, 0, 110, 90)  # x0, y0, x1, y1 around the top-left corner
tiles = []
labels = {'bbox_mirror': 'A. Mirror at the bounding box\n(Chromium today)', 'transparent': 'B. Transparent outside the clip,\ncomposited over the backdrop',
          'normalized': 'C. Outside pixels get no weight,\nkernel renormalized', 'curved_mirror': 'D. Outside pixels filled by\nreflecting across the curve', 'clamp': 'E. Repeat the nearest\nedge pixel'}
font = ImageFont.load_default(size=19)
def tile(img, label):
    a = img[crop[1]:crop[3], crop[0]:crop[2]]
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize(((crop[2]-crop[0]) * scale, (crop[3]-crop[1]) * scale), Image.NEAREST)
    canvas = Image.new('RGB', (im.width, im.height + 56), (24, 24, 24))
    canvas.paste(im, (0, 56)); ImageDraw.Draw(canvas).multiline_text((8, 6), label, fill=(230, 230, 230), font=font, spacing=4)
    return canvas
tiles.append(tile(compose_visible(tex, (0, 0, 0)), 'Card content without blur\n(black page outside the card)'))
for m in methods:
    tiles.append(tile(run(tex, (0, 0, 0), m), labels[m]))
cols = 3; tw, th = tiles[0].size; gap = 16
sheet = Image.new('RGB', (cols * tw + (cols + 1) * gap, 2 * th + 3 * gap), (12, 12, 12))
for i, t in enumerate(tiles):
    sheet.paste(t, (gap + (i % cols) * (tw + gap), gap + (i // cols) * (th + gap)))
sheet.save(sys.argv[1])
print(json.dumps(numbers))
