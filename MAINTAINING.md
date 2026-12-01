# Maintaining mixo-ar

## Run the gate

From the repo root, in order, before every push:

1. `npm test`  (92 tests, under 1 s)
2. `npm run test:browser`  (25 tests, about 70 s; needs Playwright browsers)

There is no build, lint or CI step. GitHub Pages publishes the branch as it is.

## Traps

- Cache tickets: every import and asset URL carries `?v=<number>` (now `2026112701`). Browsers keep old files unless it changes. When you change a JS or CSS file, bump the number everywhere it appears: `grep -rn "?v=" index.html assets/js`. `tests/url-models.test.mjs` fails if an imported module lacks the page ticket (see also `assets/js/puck/README.md`).
- `assets/js/puck/` is copied from `mixospatial/web/src/`. Fix it there, then copy again (see its README).
- Shop domains live only in `shops.json`; a bad entry silently shows "no preview" (README explains).
- Open the site over http, not as a `file://` page.

## Large-file debt

Regenerate: `git ls-files -- '*.js' '*.css' '*.mjs' '*.py' '*.html' | grep -v '^assets/vendor/' | xargs wc -l | awk '$1>600' | sort -rn`

| File | Lines | Reason |
|---|---|---|
| `assets/js/mixo-ar.js` | 1337 | page logic |
| `assets/css/mixo-ar.css` | 856 | one stylesheet |
| `assets/js/puck-panel.js` | 651 | UI panel plus `fakePuck` test double |
| `tests/browser/overlay.test.mjs` | 601 | test |
| `assets/vendor/three/three.webgpu.js` (77115), `three.core.js` (58773), `three.module.js` (18251), `addons/exporters/GLTFExporter.js` (3595), `three.tsl.js` (634), `addons/loaders/OBJLoader.js` (955), `model-viewer/model-viewer.min.js` (1093) | | third-party, not ours to cut |

Next cuts:

- `assets/js/mixo-ar.js`: the `I18N` string table (one block near the top) can move to `assets/js/i18n.js` as soon as a second page or a test needs the strings without mounting the page. It is data in, strings out, so it is a job and not a hub. Other parts share page state; leave them.
- `assets/js/puck-panel.js`: `fakePuck` (line about 575, a demo/test double) can move to its own file when anything else wants to use it.
- `assets/css/mixo-ar.css`: no second consumer; split by component only if a second page appears.

## Known rough edges

- Local picked STL/OBJ files cannot always be opened by the OS AR viewers (temporary blob URLs). See the README, "Mobile AR".
- Remote models need CORS headers allowing the Pages origin.

## Decisions

> Doc scope decided 2026-12-02 (owner: "easy for human coding without reliant on ai"). Fable (decider) and
> Codex (second opinion) voted. Data/fixture/asset folders: one provenance README at the parent, no per-file
> map — Fable (b), Codex (a: per-file map); Fable's call taken. Third-party code: one parent entry with upstream
> and version — Fable (b), Codex (a). vendor/ copies: documented in the consumer, maps stay at the source —
> both (b). Large-file debt: every file listed, written next cuts for the top files, the rest grouped by
> reason — Fable (b), Codex (a: a cut per file). Docs added only as new files where someone else's
> uncommitted work is in the tree — both (a).
