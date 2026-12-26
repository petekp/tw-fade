# Blur without Vite

Use `tw-fade generate` when your app serves HTML or renders components outside a Vite client HTML build. For a Vite client app, use [the plugin](./blur.md) instead. Both paths produce the CSS for the same wrapper.

## Generate the files

[Install tw-fade](../AGENTS.md#find-the-scroll-container) in the app package. Run the local CLI with Node.js 20.19 or newer. Pick the directory your app serves as static assets.

| App | Default output directory | Where to load the stylesheet |
| --- | --- | --- |
| Plain HTML | `tw-fade/` under the served root | Each page's `<head>` |
| [Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/public-folder) | `public/tw-fade` | Shared layout or document |
| [Astro](https://docs.astro.build/en/basics/project-structure/#public) | `public/tw-fade` | Shared layout's `<head>` |
| [Nuxt](https://nuxt.com/docs/4.x/directory-structure/public) | `public/tw-fade` | [`app.head.link`](https://nuxt.com/docs/4.x/getting-started/seo-meta) in `nuxt.config.ts` |
| [SvelteKit](https://svelte.dev/docs/kit/project-structure) | `static/tw-fade` | `src/app.html` |

For the default vertical profile, run the command below. Substitute the output directory from the table.

```sh
npx tw-fade generate --out public/tw-fade
```

For custom settings, use one of these approaches.

- Create [`tw-fade.config.json`](./blur.md#configure-strength-and-progressive-blur) in the working directory. The same command picks it up. Use `--config ./path/to/settings.json` for a different file.
- Without a settings file, use single-profile flags. For example, `npx tw-fade generate --axis x --strength 6 --progressive --out public/tw-fade` creates `fade-blur-x`. The CLI rejects single-profile flags alongside a config file.

Run generation before the app's dev and build commands so a clean install includes the CSS. Keep existing script steps. For example, in an npm Next.js app with the default scripts, use the local binary in `package.json`.

```json
{
  "scripts": {
    "dev": "tw-fade generate --out public/tw-fade && next dev",
    "build": "tw-fade generate --out public/tw-fade && next build"
  }
}
```

Regenerate after changing settings. Keep `blur.css` with `tw-fade-manifest.json`. The manifest records the profiles and file hashes. If generation refuses to overwrite local edits, preserve them and resolve ownership or choose another directory.

## Install once per document

For an app served at `/`, load the generated file as follows.

```html
<link rel="stylesheet" href="/tw-fade/blur.css">
```

For a static site mounted at a subpath, use a link relative to each HTML file. For example, use `./tw-fade/blur.css` in `index.html` and `../tw-fade/blur.css` in `posts/index.html`. For server routes, include the app's deployment base in the URL.

For Next.js App Router with React 19, render a [stylesheet link](https://react.dev/reference/react-dom/components/link#linking-to-a-stylesheet) inside the root layout's `<body>`.

```jsx
<link rel="stylesheet" href="/tw-fade/blur.css" precedence="default" />
```

For Nuxt, append `{ rel: 'stylesheet', href: '/tw-fade/blur.css' }` to `app.head.link`. In SvelteKit, use the asset placeholder in `src/app.html`.

```html
<link rel="stylesheet" href="%sveltekit.assets%/tw-fade/blur.css">
```

The output includes the base fade utilities. Load it before your app's Tailwind stylesheet so responsive utilities can override the defaults. Do not import `tw-fade/blur.css` separately. Serve the files over same-origin HTTP(S).

## Wrap the scroller

```html
<div class="fade-blur-frame">
  <div class="messages fade-blur-scroll fade-blur-y" tabindex="0" aria-label="Messages">
    <div class="content">…</div>
  </div>
</div>
```

```css
.messages { height: 24rem; }
.content { padding: 1rem; }
```

Add `fade-y` on the scroller to combine opacity and blur. For horizontal profiles, put `dir="ltr"` or `dir="rtl"` on the frame. See the [horizontal, rounded and glass examples](./blur.md#add-the-wrapper) for layout constraints. Keep `fade-blur-scroll` when temporarily removing the profile class to disable blur.

## Verify the output

- For static output, pass the directory that contains the HTML and maps to the site root. For example, run `npx tw-fade check --dist public --json` for `public/index.html` with `public/tw-fade/blur.css`.
- For server-rendered pages, run `npx tw-fade check --dist public/tw-fade --json` with the actual generation directory. Use `static/tw-fade` for a default SvelteKit app. Use this asset check and test the deployed URL in a browser when a server adds a path prefix absent from the build directory.

Keep the manifest beside the stylesheet. The checker compares the CSS bytes with the hash in the manifest. Run it before any step that rewrites the CSS. Check that `ok` is true and `classes` matches the generated profiles. A report with `checkedHtml: 0` covers assets only. Verify the actual link, frames and scroll behavior [in the running app](../AGENTS.md#verify-the-app).
