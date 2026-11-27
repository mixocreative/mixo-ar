# The viewer core

These modules are the 3D viewer: the `<model-viewer>` element, the variant dropdown, the status line,
the load/progress/error handling and the fallback model. This page (`assets/js/mixo-ar.js`) imports
them directly.

**mixoweb no longer keeps a copy.** Until 2026-11-27 the shop vendored `viewer.js` byte for byte at a
pinned commit and ran a viewer page of its own. Now its *View in 3D* button opens this page with a
shop link (`?shop=mixo&p=<slug>`, see the top-level README and `../shop-source.js`), so a viewer fix
made here reaches shop customers when GitHub Pages publishes it, with nothing to sync.

## What belongs in here, and what does not

The core takes **a list of models and renders them**. It knows nothing about where that list came
from, and it loads every `url` it is handed: deciding what may be loaded is the page's job.

What stays in the page (`assets/js/mixo-ar.js` and the modules beside it), on purpose:

- **Where the models come from.** `?src=`, `?model=` and `?models=`, files somebody picks, or a shop
  link, whose feed answer is filtered to the shop's own domain in `../shop-source.js`.
- **Which URLs may be loaded at all.** Any `http`/`https` model, and the `blob:` URLs the page makes
  from picked files. A rule moved into the core would apply to every source at once.
- **Language.** The page switches language in the browser and passes the core a plain object of
  strings.
- **Conversion, and local files.** STL, OBJ, PLY and 3MF are converted to GLB with the vendored
  three.js before the core sees them.

The core reaches that last group through two optional hooks on `mountViewer`:

- `prepare(url)` — a promise for a URL the viewer can display. Omitted, the `src` is set as given.
- `progress(fraction)` — maps model-viewer's download fraction onto the page's progress bar.
  Omitted, no bar is drawn at all.

## The page contract

The core finds these in the document:

| Selector | What it is |
| --- | --- |
| `[data-mixo-ar]` | the stage the viewer is appended to; its `data-fallback` is the placeholder model |
| `.ar-status` | the one-line status element (`role="status"`) |
| `#ar-button` | the page's own AR button, moved into the viewer's `ar-button` slot |
| `[data-sheet]` | a button opening the `<dialog>` whose id it names |

## What this core is *not* for: the planned puck page

This core is **`model-viewer` end to end** — it creates that element, sets its attributes, listens to
its events and writes its `src`. That is worth saying out loud, because the next page planned for
this repository deliberately will **not** use it.

`mixospatial`'s Bluetooth orientation puck gets a page here (`mixospatial/docs/decisions/0008`), and
its own module, because of the renderer and nothing else:

- `model-viewer` takes orientation as a **Euler string**. A quaternion converted to Euler every frame
  flips near ±90° of pitch — an attitude a hand-held puck passes through constantly — so the page
  would show a gimbal artefact the device does not have.
- Its runtime camera API, `camera-orbit`, is spherical: **two rotational degrees of freedom and a
  locked up-vector**. A quaternion has three, so rolling the puck about the viewing axis would do
  nothing. Driving the camera from a full quaternion needs the camera's own quaternion.

So that page drives this repository's **vendored three.js** directly. Reaching into `model-viewer`'s
internal three.js scene is unsupported and breaks on upgrade; two sibling modules is the honest
shape. What the two pages share is the *page*, not the renderer: the chrome, the i18n, the sheets and
the `?src=` contract — "one viewer, two input modes chosen by the device: AR on mobile, the puck on
desktop" (owner, 2026-11-15).

**The puck code itself is not ours either.** `mixospatial/web/src/puck.ts` is radio-in,
quaternion-out and framework-free; it ships as a built plain ES module precisely so this repository
can vendor and hash-pin it the way it vendors three.js, with no build step. What a turn *means* — the
zero, the placement — belongs to `mixo-geocore`, whose shared code is forbidden a renderer import by
its rule D22 and held to it by a test. That is what lets one puck serve this page, mixoDental
(three.js) and mixoMesh (Babylon) without any of them inheriting another's engine.
