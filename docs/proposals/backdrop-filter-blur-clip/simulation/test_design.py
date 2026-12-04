
import json, os, sys
sys.argv = [sys.argv[0], '/dev/null']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'edge_sim.py')).read().split("methods = ['bbox_mirror'")[0])
from scipy.ndimage import distance_transform_edt
methods = ['bbox_mirror', 'transparent', 'normalized', 'curved_mirror', 'clamp']
# halo: page is white within 4px outside the card's edge, black beyond
outside = COV < 0.5
dist = distance_transform_edt(outside)
def run_halo(content, m, halo_px):
    page = np.where((dist <= halo_px)[..., None], 255.0, 0.0) * np.ones((H, W, 3))
    c = COV[..., None]
    img = c * content + (1 - c) * page
    if m == 'none':
        return img
    I = img; M = COV[:, :BW][..., None]; band = I[:, :BW]
    if m == 'bbox_mirror': T = blur(band)
    elif m == 'transparent': T = blur(band * M) + (1 - blur(M)) * band
    elif m == 'normalized': T = blur(band * M) / np.maximum(blur(M), 1e-6)
    elif m == 'curved_mirror':
        rx, ry = reflect_points(PX); T = blur(M * band + (1 - M) * sample(I, rx, ry))
    elif m == 'clamp':
        nx, ny = nearest_points(PX); T = blur(M * band + (1 - M) * sample(I, nx, ny))
    out = img.copy(); out[:, :BW] = T
    return c * out + (1 - c) * page
res = {}
white = np.ones((H, W, 3)) * 255.0
line = white.copy(); line[8, 12:60] = 0   # matches test 002: left 12px, top 8px, width 48px
for halo in (2,):
    ref = run_halo(white, 'none', halo)
    for m in methods + ['none']:
        d_u = np.abs(run_halo(white, m, halo) - ref).max(-1)
        d_l = np.abs(run_halo(line, m, halo) - ref).max(-1)
        card = COV > 0
        res.setdefault(m, {})[f'halo{halo}'] = {'uniform_max': round(float(d_u[card].max()), 1), 'uniform_px_over_1': int((d_u[card] > 1).sum()),
            'line_max': round(float(d_l[card].max()), 1), 'line_px_over_0_5': int((d_l[card] > 0.5).sum()), 'line_px_over_24': int((d_l[card] > 24).sum())}
print(json.dumps(res))
