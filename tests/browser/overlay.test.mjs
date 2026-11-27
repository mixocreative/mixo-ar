/**
 * Browser tests for things that only misbehave in a real, rendering page.
 *
 * The loading overlay is one of them: whether it clears depends on model-viewer's
 * lifecycle events and on requestAnimationFrame, neither of which behaves normally in a
 * backgrounded tab. Playwright's Chromium runs the page as visible, so these assertions
 * mean something.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../..', import.meta.url));
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

let server;
let browser;
let origin;

before(async () => {
  server = createServer(async (request, response) => {
    const path = decodeURIComponent(request.url.split('?')[0]);
    const file = join(root, normalize(path === '/' ? '/index.html' : path));

    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end('not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
});

async function openViewer(url) {
  const page = await browser.newPage();
  const errors = [];

  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });

  return { page, errors };
}

/** Is the status overlay actually on screen, as a user would see it? */
function overlayVisible(page) {
  return page.evaluate(() => {
    const status = document.querySelector('.ar-status');

    if (!status || status.hidden) {
      return false;
    }

    const style = getComputedStyle(status);

    return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.01;
  });
}

test('a page opened with no model shows the default model, which is just a file', async () => {
  // `assets/ar/default-model.glb` is what a person replaces with something meaningful. If it were renamed or the
  // page stopped loading it, the page would open on an empty stage and nothing else would say so.
  const { page, errors } = await openViewer(`${origin}/index.html`);
  // The `src` PROPERTY: the page sets it from code, so the HTML attribute is empty.
  const src = await page.evaluate(() => document.querySelector('model-viewer')?.src || '');

  assert.match(src, /assets\/ar\/default-model\.glb/, 'the page did not load the default model');
  assert.deepEqual(errors, [], 'the default model raised a page error');
  await page.close();
});

test('the page really is visible, so these assertions are meaningful', async () => {
  const { page } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  const environment = await page.evaluate(async () => {
    const ran = await new Promise((resolve) => {
      let fired = 0;
      requestAnimationFrame(() => { fired += 1; });
      setTimeout(() => resolve(fired), 400);
    });

    return { visibility: document.visibilityState, rafRan: ran };
  });

  assert.equal(environment.visibility, 'visible');
  assert.ok(environment.rafRan > 0, 'requestAnimationFrame must run for this suite to prove anything');
  await page.close();
});

test('the loading overlay clears once a URL model has loaded', async () => {
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  // Give any trailing progress event a chance to repaint the overlay.
  await page.waitForTimeout(1500);
  const visible = await overlayVisible(page);
  const text = await page.evaluate(() => document.querySelector('.ar-status')?.textContent || '');

  assert.deepEqual(errors, []);
  assert.equal(visible, false, `overlay should be gone but still reads: ${text.trim()}`);
  await page.close();
});

test('the loading overlay clears after loading a model from the device', async () => {
  const { page } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.setInputFiles('#model-file-input', join(root, 'assets', 'ar', 'fallback.glb'));
  await page.waitForTimeout(3000);

  const visible = await overlayVisible(page);
  const text = await page.evaluate(() => document.querySelector('.ar-status')?.textContent || '');

  assert.equal(visible, false, `overlay should be gone but still reads: ${text.trim()}`);
  await page.close();
});

test('a textured OBJ loads with its companions and clears the overlay', async () => {
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.setInputFiles('#model-file-input', [
    join(root, 'tests', 'fixtures', 'quad.obj'),
    join(root, 'tests', 'fixtures', 'quad.mtl'),
    join(root, 'tests', 'fixtures', 'quad_texture.png'),
  ]);
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  await page.waitForTimeout(1500);

  assert.deepEqual(errors, [], 'converting an OBJ must not raise');
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('a PLY with per-vertex colour loads and clears the overlay', async () => {
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'tetra.ply'));
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  await page.waitForTimeout(1500);

  assert.deepEqual(errors, []);
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('a 3MF archive loads and clears the overlay', async () => {
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'pyramid.3mf'));
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  await page.waitForTimeout(1500);

  assert.deepEqual(errors, []);
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('a corrupt model reports a failure instead of hanging or crashing', async () => {
  const { page } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'broken.ply'));
  await page.waitForTimeout(2500);

  const message = await page.evaluate(() => document.querySelector('.ar-status')?.textContent || '');

  assert.ok(await overlayVisible(page), 'a failure must be shown, not swallowed');
  assert.match(message, /could not be loaded|無法載入|読み込めません/);
  await page.close();
});

test('an OBJ chosen without its .mtl still loads, and says why it looks plain', async () => {
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);
  const said = [];

  // The advice appears during loading, so capture it rather than reading the end state.
  await page.exposeFunction('noteStatus', (text) => said.push(text));
  await page.evaluate(() => {
    const status = document.querySelector('.ar-status');

    new MutationObserver(() => window.noteStatus(status.textContent || '')).observe(
      status,
      { childList: true, characterData: true, subtree: true },
    );
  });

  await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'quad.obj'));
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  await page.waitForTimeout(1200);

  assert.deepEqual(errors, [], 'a missing companion is not an error, just no material');
  assert.ok(
    said.some((text) => /was not included|未被包含|含まれていない/.test(text)),
    `the missing .mtl should be explained, saw: ${said.slice(-3).join(' | ')}`,
  );
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('a local selection shows one model, not several', async () => {
  // Extra files in a local selection are an OBJ's companions, not more models. Lists of
  // several models are a URL feature, where they can also come from another host.
  const { page } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.setInputFiles('#model-file-input', [
    join(root, 'tests', 'fixtures', 'quad.obj'),
    join(root, 'tests', 'fixtures', 'tetra.ply'),
  ]);
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 40000 });
  await page.waitForTimeout(1200);

  const choices = await page.evaluate(() => document.querySelectorAll('select.ar-variants option').length);

  assert.ok(choices <= 1, `a local load should show one model, found ${choices}`);
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('object URLs do not accumulate across repeated loads', async () => {
  const { page } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  await page.evaluate(() => {
    window.__live = new Set();
    const make = URL.createObjectURL.bind(URL);
    const drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = make(blob); window.__live.add(url); return url; };
    URL.revokeObjectURL = (url) => { window.__live.delete(url); return drop(url); };
  });

  for (let round = 0; round < 3; round += 1) {
    await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'tetra.ply'));
    await page.waitForTimeout(2500);
  }

  const live = await page.evaluate(() => window.__live.size);

  // One model is on screen, so a small number is expected; growth per load is not.
  assert.ok(live <= 3, `object URLs should not pile up, ${live} still held after three loads`);
  await page.close();
});

test('an OBJ given by URL resolves its .mtl and texture from the same folder', async () => {
  // 3DGEN's viewer fetches a model's companions by URL. This viewer should too:
  // the .obj names its .mtl, which names its texture, and both sit beside it.
  const page = await browser.newPage();
  const errors = [];
  const fetched = [];

  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => fetched.push(new URL(request.url()).pathname));

  await page.goto(`${origin}/index.html?model=./tests/fixtures/quad.obj`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  await page.waitForTimeout(1200);

  assert.deepEqual(errors, []);
  assert.ok(fetched.some((path) => path.endsWith('quad.obj')), 'the model itself was fetched');
  assert.ok(fetched.some((path) => path.endsWith('quad.mtl')), 'the .mtl named by the obj was fetched');
  assert.ok(fetched.some((path) => path.endsWith('quad_texture.png')), 'the texture named by the mtl was fetched');
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

/** A second origin, so cross-domain model hosting can be exercised for real. */
async function startOtherOrigin({ cors }) {
  const other = createServer(async (request, response) => {
    const file = join(root, decodeURIComponent(request.url.split('?')[0]));
    const headers = { 'content-type': 'application/octet-stream' };

    if (cors) {
      headers['access-control-allow-origin'] = '*';
    }

    try {
      response.writeHead(200, headers).end(await readFile(file));
    } catch {
      response.writeHead(404).end('no');
    }
  });

  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));

  return { other, base: `http://127.0.0.1:${other.address().port}` };
}

test('an OBJ hosted on another domain loads when that domain allows it', async () => {
  const { other, base } = await startOtherOrigin({ cors: true });

  try {
    const page = await browser.newPage();
    const errors = [];

    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/index.html?model=${encodeURIComponent(`${base}/tests/fixtures/quad.obj`)}`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
    await page.waitForTimeout(1200);

    assert.deepEqual(errors, []);
    assert.equal(await overlayVisible(page), false);
    await page.close();
  } finally {
    await new Promise((resolve) => other.close(resolve));
  }
});

test('a cross-domain model without CORS fails visibly instead of hanging', async () => {
  const { other, base } = await startOtherOrigin({ cors: false });

  try {
    const page = await browser.newPage();

    await page.goto(`${origin}/index.html?model=${encodeURIComponent(`${base}/tests/fixtures/quad.obj`)}`, { waitUntil: 'load' });
    await page.waitForTimeout(6000);

    const message = await page.evaluate(() => document.querySelector('.ar-status')?.textContent || '');

    // Naming the cause matters: the fix is on the host serving the model, not here.
    assert.match(
      message,
      /does not allow|不允許|許可していません/,
      `a blocked cross-domain model should name the cause, got: ${message.trim()}`,
    );
    await page.close();
  } finally {
    await new Promise((resolve) => other.close(resolve));
  }
});

test('one zip holding an OBJ, its mtl and texture loads as a textured model', async () => {
  // A browser cannot read a file the user did not pick, so an archive is the only way
  // to bring a model and its dependencies in with a single choice - which is what makes
  // this work on a phone, where multi-select is hidden behind a menu.
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);
  const said = [];

  await page.exposeFunction('noteStatus', (text) => said.push(text));
  await page.evaluate(() => {
    const status = document.querySelector('.ar-status');

    new MutationObserver(() => window.noteStatus(status.textContent || '')).observe(
      status,
      { childList: true, characterData: true, subtree: true },
    );
  });

  await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'quad_bundle.zip'));
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 40000 });
  await page.waitForTimeout(1500);

  assert.deepEqual(errors, []);
  assert.ok(
    !said.some((text) => /was not included|未被包含|含まれていない/.test(text)),
    'the material came from the archive, so nothing should be reported missing',
  );
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('opening a folder finds the model, its mtl and its texture on its own', async () => {
  // One action, no companion picking: the folder is handed over and the OBJ's own
  // mtllib and map_Kd lines lead to everything else.
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);
  const said = [];

  await page.exposeFunction('noteStatus', (text) => said.push(text));
  await page.evaluate(() => {
    const status = document.querySelector('.ar-status');

    new MutationObserver(() => window.noteStatus(status.textContent || '')).observe(
      status,
      { childList: true, characterData: true, subtree: true },
    );
  });

  const folderControl = await page.evaluate(() => {
    const label = document.querySelector('[data-folder-pick]');

    return { exists: Boolean(label), visible: label ? !label.hidden : false };
  });

  assert.ok(folderControl.exists, 'the folder control is on the page');
  assert.ok(folderControl.visible, 'and is shown, because this browser supports folders');

  // Playwright hands the input the folder's contents, which is what the browser does.
  await page.setInputFiles('#model-folder-input', join(root, 'tests', 'fixtures', 'quad_folder'));
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 40000 });
  await page.waitForTimeout(1500);

  assert.deepEqual(errors, []);
  assert.ok(
    !said.some((text) => /was not included|未被包含|含まれていない/.test(text)),
    'the material was traced from the folder, so nothing should be reported missing',
  );
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('a stored zip opens without needing decompression support', async () => {
  // Archives written without compression need no DecompressionStream, so this path
  // works even on browsers that lack it.
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);
  const said = [];

  await page.exposeFunction('noteStatus', (text) => said.push(text));
  await page.evaluate(() => {
    const status = document.querySelector('.ar-status');

    new MutationObserver(() => window.noteStatus(status.textContent || '')).observe(
      status,
      { childList: true, characterData: true, subtree: true },
    );
  });

  await page.setInputFiles('#model-file-input', join(root, 'tests', 'fixtures', 'quad_stored.zip'));
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 40000 });
  await page.waitForTimeout(1500);

  assert.deepEqual(errors, []);
  assert.ok(
    !said.some((text) => /was not included|未被包含|含まれていない/.test(text)),
    'the material came out of the archive',
  );
  await page.close();
});

test('a zip is offered by the file picker on every platform', async () => {
  const { page } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);

  const accept = await page.evaluate(() => document.getElementById('model-file-input')?.getAttribute('accept') || '');

  // Desktop keeps the explicit list; iOS drops the attribute entirely, which allows all.
  assert.ok(accept === '' || accept.includes('.zip'), `zip should be selectable, accept was: ${accept}`);
  await page.close();
});

test('dropping a file still loads it, now that drops read folders too', async () => {
  // The drop path had no browser test at all until the handler was changed to walk dropped
  // folders through the entries API. A synthetic DataTransfer has no filesystem entries -
  // `webkitGetAsEntry()` returns null on one - so this exercises exactly the fallback that keeps
  // an ordinary file drop working. The folder half cannot be driven synthetically: only a real
  // drag from a real file manager carries entries, so it is covered by unit tests over the walk.
  // Opened with a model, because `openViewer` waits for one: a bare page builds no viewer at all.
  const { page, errors } = await openViewer(`${origin}/index.html?model=./assets/ar/fallback.glb`);
  const stl = await readFile(join(root, 'tests', 'fixtures', 'triangle.stl'));

  await page.evaluate(async (bytes) => {
    const file = new File([new Uint8Array(bytes)], 'triangle.stl', { type: 'model/stl' });
    const transfer = new DataTransfer();

    transfer.items.add(file);
    document.querySelector('[data-mixo-ar]').dispatchEvent(
      new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
    );
  }, [...stl]);

  // The dropped STL is converted to a GLB blob, so the new src is what proves the drop arrived -
  // `loaded` is already true from the model the page opened with.
  await page.waitForFunction(
    () => document.querySelector('model-viewer')?.src?.startsWith('blob:') === true,
    null,
    { timeout: 40000 },
  );
  // `loaded` is the previous model's answer until the converted one replaces it, so waiting on the
  // status going away is what actually says the drop finished - and it is the end state the test is
  // about. Asserting it the instant `loaded` flips caught the model mid-load two runs in three.
  await page.waitForFunction(
    () => {
      const status = document.querySelector('.ar-status');

      return document.querySelector('model-viewer')?.loaded === true && Boolean(status) && status.hidden;
    },
    null,
    { timeout: 40000 },
  );

  assert.deepEqual(errors, []);
  assert.equal(await overlayVisible(page), false);
  await page.close();
});

test('an alignment nobody answers cancels itself after two minutes, and lets the puck go', async () => {
  // Nothing may hang: the card freezes the model and the puck holds its blue LED on while it waits
  // (mixospatial decision 0017), so a person who walks away must not leave either stuck. A fake clock,
  // because the real wait is two minutes.
  const page = await browser.newPage();

  await page.clock.install();
  await page.goto(`${origin}/index.html?puck=fake&model=./assets/ar/fallback.glb`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  await page.waitForSelector('[data-puck-control]:not([hidden])');
  await page.click('[data-puck-toggle]');
  await page.click('[data-puck-connect]');
  await page.waitForSelector('[data-align-card]:not([hidden])', { timeout: 10000 });

  assert.equal(await page.evaluate(() => window.__fakePuck.alignHeld), true, 'the puck was not asked to signal');

  await page.clock.fastForward(119000);
  assert.equal(await page.isVisible('[data-align-card]'), true, 'it gave up before two minutes');

  await page.clock.fastForward(2000);
  await page.waitForSelector('[data-align-card]', { state: 'hidden', timeout: 5000 });

  assert.equal(await page.evaluate(() => window.__fakePuck.alignHeld), false, 'the puck was left signalling');
  await page.close();
});

test('the puck drives the model, and the two ways of stopping differ', async () => {
  // Decision 0009: a deliberate Disconnect returns the view to default, because pressing it means
  // "I am finished". An unintended link loss freezes it instead and says so - an interruption is
  // not an ending. The fake puck stands in for hardware that does not exist yet.
  const { page, errors } = await openViewer(`${origin}/index.html?puck=fake&model=./assets/ar/fallback.glb`);

  await page.waitForSelector('[data-puck-control]:not([hidden])');
  await page.click('[data-puck-toggle]');
  await page.click('[data-puck-connect]');

  // Connecting walks straight into Align. It does NOT finish by itself any more (0010): the person confirms,
  // by a double-tap on the puck or by the button, and the fake puck does neither on its own. So press the
  // button - repeatedly, because it does nothing until the first readings have arrived.
  await page.waitForSelector('[data-align-card]:not([hidden])', { timeout: 10000 });
  await page.waitForFunction(
    () => {
      document.querySelector('[data-align-now]').click();
      return document.querySelector('[data-align-card]').hidden;
    },
    null,
    { timeout: 20000, polling: 250 },
  );

  const turning = await page.waitForFunction(
    () => document.querySelector('model-viewer')?.getAttribute('orientation') || false,
    null,
    { timeout: 20000 },
  );

  assert.ok(await turning.jsonValue(), 'the model is being turned by the puck');

  // A drop is not a disconnect: the angle the hand left behind stays on screen.
  const frozen = await page.evaluate(async () => {
    const before = document.querySelector('model-viewer').getAttribute('orientation');

    window.__fakePuck.drop();
    await new Promise((resolve) => setTimeout(resolve, 400));

    return { before, after: document.querySelector('model-viewer').getAttribute('orientation') };
  });

  assert.equal(frozen.after, frozen.before, 'a lost link freezes the view, it does not reset it');
  assert.match(await page.textContent('[data-puck-state]'), /lost|went out of range/i);

  // And the deliberate one does reset it.
  await page.evaluate(() => {
    document.querySelector('model-viewer').setAttribute('orientation', '0deg 0deg 0deg');
    window.__fakePuck.connect();
  });

  // Not "the align card is hidden" - it already is, from the drop. The model moving again is what
  // actually says this puck is connected and lined up. A reconnect opens Align again (0010) and the model
  // stays put until the person confirms, so confirm, as above.
  await page.waitForFunction(
    () => {
      document.querySelector('[data-align-now]')?.click();

      const shown = document.querySelector('model-viewer')?.getAttribute('orientation');

      return Boolean(shown) && shown !== '0deg 0deg 0deg';
    },
    null,
    { timeout: 25000 },
  );

  // Choosing an item closes the menu it came from, so it has to be opened again to press Disconnect.
  await page.click('[data-puck-toggle]');
  await page.click('[data-puck-connect]');
  // Back to the identity, not to no attribute at all: model-viewer cannot parse an absent one.
  await page.waitForFunction(
    () => document.querySelector('model-viewer')?.getAttribute('orientation') === '0deg 0deg 0deg',
    null,
    { timeout: 10000 },
  );

  assert.deepEqual(errors, []);
  await page.close();
});
