# mixo AR standalone viewer

Static GitHub Pages viewer for 3D models: no framework, no bundler, plain ES modules, with
`model-viewer` and three.js vendored rather than loaded from a CDN.

## Quick start for humans

- Prerequisites: Node.js 22 or newer (checked with 22.15 / npm 11), a modern browser. Python 3 only for `tools/` and `tests/fixtures/make_3mf_fixtures.py`.
- Install (once, for the tests only; the site itself needs nothing): `npm install`
- Build: none. The folder is the site.
- Run: serve the folder and open it, for example `python -m http.server 8000` then `http://127.0.0.1:8000/`. Opening `index.html` as a file will not work (ES modules need http).
- Test: `npm test` (92 unit tests, under 1 s). `npm run test:browser` (25 Playwright tests, about 70 s, needs Playwright's browsers: `npx playwright install chromium`). `npm run test:all` runs both.
- Maintaining it: [MAINTAINING.md](MAINTAINING.md).

### Where to look first

- `index.html`: the one page. Loads `assets/js/mixo-ar.js` and the CSS, each with a `?v=` cache ticket.
- `assets/js/mixo-ar.js`: the page: where models come from, accepted files, language strings.
- `assets/js/core/`: the viewer itself (takes a list of models and renders them). See its README.
- `assets/js/shop-source.js` and `shops.json`: the shop link (`?shop=&p=`) and the allowed shop domains.
- `assets/js/core/convert/`: STL / OBJ / PLY / 3MF to GLB conversion in the browser.
- `assets/js/puck/` and `assets/js/puck-panel.js`: the Bluetooth "puck" orientation client (copied from mixospatial).
- `assets/vendor/`: third-party (model-viewer, three.js). Do not edit.
- `tests/`: `*.test.mjs` unit tests (Node's test runner), `tests/browser/` Playwright tests, `tests/fixtures/` sample model files.
- `tools/make-orientation-cube.py`: regenerates `assets/ar/orientation-cube.glb`.

### Third-party code

- `assets/vendor/model-viewer/`: `@google/model-viewer` 3.5.0, unmodified. Details and hash in its README. Replace by upgrading, never by hand edit.
- `assets/vendor/three/`: three.js r180 (MIT; `three.core.js`, `three.module.js`, `three.webgpu.js`, `three.tsl.js` and `addons/`), upstream https://github.com/mrdoob/three.js. Local patches: unverified, assume none. Replace by upgrading.

## This page is the shop's 3D viewer

Since 2026-11-27 the shop (mixoweb, www.mixocreative.com) has no viewer of its own: its *View in 3D*
button opens this page with a **shop link**, and this page asks the shop which models that product has.

```text
https://mixocreative.github.io/mixo-ar/?shop=mixo&p=<product slug>&lang=zh
```

| part | meaning |
| --- | --- |
| `shop=mixo` | a name from [`shops.json`](shops.json), never an address |
| `p=` | the product's slug, the same name its shop page uses |
| `lang=` | `en`, `ja` or `zh`; the language the customer was reading |

The page reads `https://www.mixocreative.com/<lang>/ar-models/?product=<slug>`, without cookies, and
loads only the models that list names on the same domain. An unknown product, a failed read, or a
product with no models shows the placeholder and "There is no 3D preview for this product yet".
The code is [`assets/js/shop-source.js`](assets/js/shop-source.js).

### If the shop's domain changes

Edit **one line** in [`shops.json`](shops.json) (on GitHub: open the file, the pencil icon, change
the address, *Commit changes*):

```json
{
  "mixo": "https://www.mixocreative.com"
}
```

- Write the address as `https://` plus the domain only: no path, no slash at the end. Anything else
  is ignored, so a typo makes the shop's previews show "no preview" rather than load from somewhere
  else. `npm test` checks the file.
- Leave `mixo` as it is: that name is in every link the shop has already sent out.
- No `?v=` cache ticket needs changing: the page reads this file fresh each time.
- The shop must allow `https://mixocreative.github.io` to read its model list and model files
  (mixoweb does this in its own code; a different shop needs the same CORS headers).

The rendering core in [`assets/js/core/`](assets/js/core/README.md) takes a list of models and
renders them; where the list comes from is this page's business, not the core's.

## Local files

Use the `+` button on iPhone, Android, and desktop to choose local model files. Desktop browsers
can also drag files onto the viewer.

Supported local formats:

- `.glb`
- `.gltf`
- `.stl`
- `.obj`
- `.3mf` (with colours and textures)

STL and OBJ files are converted in the browser to temporary GLB blobs before loading. The original
file is not uploaded.

## URL parameters

Single model:

```text
https://USER.github.io/REPO/?src=https%3A%2F%2Fexample.com%2Fmodel.glb&name=Desk
```

Repeated model list:

```text
?model=one.glb&name=One&model=two.glb&name=Two
```

JSON model list:

```json
[
  { "url": "one.glb", "name": "One", "size": "2 MB" },
  { "url": "https://example.com/two.glb", "name": "Two" }
]
```

URL-encode that JSON and pass it as `?models=...`.

Remote models need to be served with CORS headers that allow GitHub Pages to fetch them.

## Mobile AR

The page keeps `model-viewer`'s mobile AR modes enabled: WebXR, Android Scene Viewer, and iOS
Quick Look. Hosted GLB/GLTF URLs are the most reliable path for AR. Local picked STL/OBJ files
are supported for in-page 3D preview on iPhone and Android after browser-side conversion, but
external OS AR viewers may reject temporary local blob URLs on some devices.
