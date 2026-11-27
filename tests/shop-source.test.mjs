import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { fetchShopModels, isShopLink, loadShops, modelsFromShopFeed, shopFeedUrl, shopRequest, shopsFrom } from '../assets/js/shop-source.js';

const SHOP = 'https://www.mixocreative.com';
const SHOPS = { mixo: SHOP };

test('shops.json is the list, and the only shop is www.mixocreative.com', async () => {
  const json = JSON.parse(await readFile(new URL('../shops.json', import.meta.url), 'utf8'));

  // Every entry survives the page's own check: a typo in shops.json fails here, not on a phone.
  assert.deepEqual(shopsFrom(json), json);
  assert.deepEqual(json, { mixo: SHOP });
});

test('a shops.json entry that is not a bare https domain is dropped', () => {
  assert.deepEqual(shopsFrom({
    good: 'https://shop.example',
    path: 'https://shop.example/en/',
    slash: 'https://shop.example/',
    plain: 'http://shop.example',
    word: 'shop.example',
    number: 7,
  }), { good: 'https://shop.example' });

  for (const json of [null, [], 'x', 3]) {
    assert.deepEqual(shopsFrom(json), {});
  }
});

test('shops.json is read past the cache, and a failure means no shops', async () => {
  let seen;
  const ok = async (url, options) => {
    seen = { url: String(url), options };
    return { ok: true, json: async () => ({ mixo: SHOP }) };
  };

  assert.deepEqual(await loadShops(ok), SHOPS);
  assert.ok(seen.url.endsWith('/shops.json'));
  assert.equal(seen.options.cache, 'no-cache');
  assert.deepEqual(await loadShops(async () => ({ ok: false })), {});
  assert.deepEqual(await loadShops(async () => { throw new TypeError('offline'); }), {});
});

test('a shop link names a known shop, a product and a language', () => {
  assert.equal(isShopLink('?shop=mixo&p=x'), true);
  assert.equal(isShopLink('?src=a.glb'), false);
  assert.deepEqual(shopRequest('?shop=mixo&p=brass-desk-marker&lang=zh', SHOPS), {
    origin: SHOP,
    product: 'brass-desk-marker',
    segment: 'zh',
  });
});

test('an unknown shop key, an address in its place, or a missing product is not a shop link', () => {
  for (const search of [
    '?shop=evil&p=x',
    '?shop=https://evil.example&p=x',
    '?shop=__proto__&p=x',
    '?shop=toString&p=x',
    '?shop=mixo',
    '?shop=mixo&p=%20',
    '?src=model.glb',
    '',
  ]) {
    assert.equal(shopRequest(search, SHOPS), null, search);
  }
});

test('an unknown language falls back to English', () => {
  assert.equal(shopRequest('?shop=mixo&p=x&lang=fr', SHOPS).segment, 'en');
  assert.equal(shopRequest('?shop=mixo&p=x', SHOPS).segment, 'en');
  assert.equal(shopRequest('?shop=mixo&p=x&lang=JA', SHOPS).segment, 'ja');
});

test('the feed address is on the shop, with the product encoded', () => {
  assert.equal(
    shopFeedUrl(shopRequest('?shop=mixo&p=a%20b%2F..&lang=ja', SHOPS)),
    `${SHOP}/ja/ar-models/?product=a%20b%2F..`,
  );
});

test('feed entries become models on the shop origin, and anything elsewhere is dropped', () => {
  const payload = {
    product: 'p',
    models: [
      { url: '/media/models/prod_1/abc.glb', filename: 'abc.glb', displayName: 'Brass', size: '2 MB' },
      { url: `${SHOP}/media/models/prod_1/def.glb`, filename: 'def.glb', displayName: '', size: '' },
      { url: 'https://evil.example/x.glb', filename: 'x.glb' },
      { url: '//evil.example/y.glb', filename: 'y.glb' },
      { url: 'javascript:alert(1)' },
      { url: 42 },
      null,
    ],
  };

  assert.deepEqual(modelsFromShopFeed(payload, SHOP), [
    { url: `${SHOP}/media/models/prod_1/abc.glb`, displayName: 'Brass', filename: 'abc.glb', size: '2 MB' },
    { url: `${SHOP}/media/models/prod_1/def.glb`, displayName: 'def.glb', filename: 'def.glb', size: '' },
  ]);
});

test('a malformed feed is an empty list', () => {
  for (const payload of [null, {}, { models: 'x' }, []]) {
    assert.deepEqual(modelsFromShopFeed(payload, SHOP), []);
  }
});

test('the feed is read without cookies, and a failure is an empty list', async () => {
  const request = shopRequest('?shop=mixo&p=brass&lang=en', SHOPS);
  let seen;
  const ok = async (url, options) => {
    seen = { url, options };
    return { ok: true, json: async () => ({ models: [{ url: '/media/models/a.glb', filename: 'a.glb' }] }) };
  };

  assert.equal((await fetchShopModels(request, ok)).length, 1);
  assert.equal(seen.url, `${SHOP}/en/ar-models/?product=brass`);
  assert.equal(seen.options.credentials, 'omit');

  assert.deepEqual(await fetchShopModels(request, async () => ({ ok: false })), []);
  assert.deepEqual(await fetchShopModels(request, async () => { throw new TypeError('blocked'); }), []);
  assert.deepEqual(await fetchShopModels(request, async () => ({ ok: true, json: async () => { throw new SyntaxError('x'); } })), []);
});
