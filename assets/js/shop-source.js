// A shop link: `?shop=mixo&p=<product slug>&lang=zh`. The shop sends its customers here with a
// product name instead of a model address, and this page asks the shop which models that product has.
//
// THE SHOP'S DOMAIN IS NOT IN THIS FILE. It is `shops.json` at the top of the repository - one line
// per shop, `"key": "https://domain"` - so a domain change is one edit there and no code. The page
// reads that file fresh each time, so no `?v=` ticket needs bumping for it.
//
// THE TRAP: `shop=` is a KEY into that list, never an address. A link that could name any origin
// would let anybody make this page read their feed under our name, so an unknown key is no shop at
// all. Every model URL the feed answers must also be on that shop's origin: the feed is trusted to
// list the product's files, not to send this page somewhere else.

export const SHOPS_FILE = new URL('../../shops.json', import.meta.url);

// The shop's URL language segments (mixoweb `Locale::urlSegment`): /en/, /ja/, /zh/.
const SHOP_LOCALE_SEGMENTS = Object.freeze(['en', 'ja', 'zh']);

/** True when the page was opened with a shop link at all, so `shops.json` is worth reading. */
export function isShopLink(search) {
  return new URLSearchParams(search || '').has('shop');
}

/**
 * The shop list from `shops.json`, keeping only entries that are a bare `https://domain`. A typo
 * there (a path, `http:`, a trailing slash) drops that shop rather than loading from somewhere odd.
 */
export function shopsFrom(json) {
  const shops = {};

  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return shops;
  }

  for (const [key, value] of Object.entries(json)) {
    try {
      const url = new URL(String(value));

      if (url.protocol === 'https:' && url.origin === value) {
        shops[key] = value;
      }
    } catch (failure) {
      // Not an address: that shop is skipped.
    }
  }

  return shops;
}

/** `shops.json`, read past the browser cache so a domain change reaches returning visitors. */
export async function loadShops(fetchImpl = fetch) {
  try {
    const response = await fetchImpl(SHOPS_FILE, { cache: 'no-cache' });

    return response.ok ? shopsFrom(await response.json()) : {};
  } catch (failure) {
    return {};
  }
}

/** The shop request in a page's query string, or null when the link is not a shop link. */
export function shopRequest(search, shops) {
  const params = new URLSearchParams(search || '');
  const key = params.get('shop');
  const product = (params.get('p') || '').trim();

  if (key === null || !Object.hasOwn(shops, key) || product === '') {
    return null;
  }

  const lang = (params.get('lang') || '').toLowerCase();

  return {
    origin: shops[key],
    product,
    segment: SHOP_LOCALE_SEGMENTS.includes(lang) ? lang : 'en',
  };
}

/** Where the shop answers one product's model list. */
export function shopFeedUrl(request) {
  return `${request.origin}/${request.segment}/ar-models/?product=${encodeURIComponent(request.product)}`;
}

/** The feed's answer as viewer models: only entries whose URL resolves onto the shop's own origin. */
export function modelsFromShopFeed(payload, origin) {
  const entries = payload && Array.isArray(payload.models) ? payload.models : [];
  const models = [];

  for (const entry of entries) {
    if (!entry || typeof entry.url !== 'string') {
      continue;
    }

    let url;
    try {
      url = new URL(entry.url, origin + '/');
    } catch (failure) {
      continue;
    }

    if (url.origin !== origin) {
      continue;
    }

    const label = String(entry.displayName || entry.filename || '').trim() || 'Model';
    models.push({
      url: url.href,
      displayName: label,
      // The on-disk name, so a download is stamped with it; the label is what the dropdown shows.
      filename: String(entry.filename || label),
      size: String(entry.size || ''),
    });
  }

  return models;
}

/**
 * The product's models, or an empty list. The shop answers an empty list for an unknown product
 * too, so a network failure and "no preview" end in the same honest sentence on screen.
 */
export async function fetchShopModels(request, fetchImpl = fetch) {
  try {
    // No cookies: the shop's origin carries its admin session, and this read needs none of it.
    const response = await fetchImpl(shopFeedUrl(request), { credentials: 'omit', mode: 'cors' });

    if (!response.ok) {
      return [];
    }

    return modelsFromShopFeed(await response.json(), request.origin);
  } catch (failure) {
    return [];
  }
}
