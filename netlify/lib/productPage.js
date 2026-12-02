/**
 * Shared product-page scraper.
 *
 * Extracted from shop-autofill so the price checker can reuse exactly
 * the same fetch hardening and parsing rather than growing a second,
 * subtly-different copy. Both callers get the SSRF host block, the
 * timeout, the 1 MB response cap, and the JSON-LD -> OpenGraph ->
 * Twitter -> <title> fallback chain.
 *
 * No env vars, no external APIs — it fetches the page and parses it
 * in-process.
 */

const { assertPublicUrl, isBlockedAddress } = require('./ssrfGuard');

const FETCH_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 1_000_000; // pages above this are truncated
const MAX_REDIRECTS = 3;

// ── Fetch with timeout + size cap ──────────────────────────────────────────

/* Errors thrown from here are deliberately generic ('blocked',
   'upstream', 'not_html', 'timeout'): callers used to echo e.message to
   the client, which turned the scraper into an oracle for what an
   internal address answered. */
async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // Redirects are followed by hand so every hop is re-checked — a
    // public page 302-ing to http://169.254.169.254/ is the classic
    // way past a check that only looks at the first URL.
    let current = await assertPublicUrl(url);
    let res;
    for (let hop = 0; ; hop++) {
      try {
        res = await fetch(current.href, {
          signal: controller.signal,
          // Pose as a regular browser — many e-commerce sites 403 on the
          // default node fetch UA. Don't include cookies / credentials.
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; VisionBoardBot/1.0; +https://visionboard.app/bot)',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-GB,en;q=0.9',
          },
          redirect: 'manual',
        });
      } catch (e) {
        throw new Error(e?.name === 'AbortError' ? 'timeout' : 'upstream');
      }
      if (res.status < 300 || res.status >= 400) break;
      const loc = res.headers.get('location');
      if (!loc || hop >= MAX_REDIRECTS) throw new Error('upstream');
      try { res.body?.cancel(); } catch { /* nothing to release */ }
      let next;
      try { next = new URL(loc, current); } catch { throw new Error('upstream'); }
      current = await assertPublicUrl(next);
    }
    if (!res.ok) throw new Error('upstream');
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/html') && !ct.includes('xml')) {
      throw new Error('not_html');
    }

    // Stream up to MAX_HTML_BYTES so a giant page doesn't OOM the lambda
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    while (received < MAX_HTML_BYTES) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.length;
      chunks.push(value);
    }
    try { reader.cancel(); } catch { /* already done */ }
    return Buffer.concat(chunks).toString('utf8');
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Synchronous first pass for callers — the hostname alone. Kept so the
 * callers can refuse obvious cases with a clear reason before any DNS;
 * the authoritative check is assertPublicUrl inside fetchWithTimeout,
 * which resolves the name and re-checks every redirect hop.
 */
function isBlockedHost(host) {
  if (!host) return true;
  const lower = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (/(^|\.)(localhost|local|internal|localdomain|home\.arpa|intranet|lan)$/.test(lower)) return true;
  // An IP literal is classified exactly; a name is left to the DNS check.
  if (/^[\d.]+$/.test(lower) || lower.includes(':')) return isBlockedAddress(lower);
  return false;
}

// ── HTML extraction ────────────────────────────────────────────────────────

function extractProductInfo(html, urlObj) {
  // Strip <script> and <style> blobs early so meta tag regexes don't
  // accidentally match content inside them.
  const cleaned = stripBlocks(stripBlocks(html, 'script'), 'style');
  // Every <meta> tag, found once and reused by each lookup below.
  const metas = openTags(cleaned, 'meta');

  // ── Strategy 1: JSON-LD schema.org Product ──
  // Re-include script tags here only for type=application/ld+json.
  const ldjson = extractAllJsonLd(html);
  for (const block of ldjson) {
    const product = findProduct(block);
    if (product) {
      return {
        name:     stringify(product.name),
        price:    formatPrice(extractPrice(product), urlObj),
        imageUrl: pickImage(product.image, urlObj),
        notes:    truncate(stringify(product.description), 220),
        source:   'json-ld',
      };
    }
  }

  // ── Strategy 2: OpenGraph tags ──
  const og = {
    title: meta(metas, 'property="og:title"') || meta(metas, "property='og:title'"),
    image: meta(metas, 'property="og:image"') || meta(metas, "property='og:image'"),
    description: meta(metas, 'property="og:description"') || meta(metas, "property='og:description'"),
    price_amount:   meta(metas, 'property="product:price:amount"') || meta(metas, 'property="og:price:amount"'),
    price_currency: meta(metas, 'property="product:price:currency"') || meta(metas, 'property="og:price:currency"'),
  };

  if (og.title || og.image) {
    return {
      name:     og.title || '',
      price:    formatPriceParts(og.price_amount, og.price_currency, urlObj),
      imageUrl: og.image ? toAbsoluteUrl(og.image, urlObj) : '',
      notes:    truncate(og.description || '', 220),
      source:   'open-graph',
    };
  }

  // ── Strategy 3: Twitter Card ──
  const tw = {
    title: meta(metas, 'name="twitter:title"'),
    image: meta(metas, 'name="twitter:image"'),
    description: meta(metas, 'name="twitter:description"'),
  };
  if (tw.title || tw.image) {
    return {
      name:     tw.title || '',
      price:    '',
      imageUrl: tw.image ? toAbsoluteUrl(tw.image, urlObj) : '',
      notes:    truncate(tw.description || '', 220),
      source:   'twitter',
    };
  }

  // ── Strategy 4: <title> tag fallback ──
  const title = titleText(cleaned);
  return {
    name:     title ? truncate(title, 100) : '',
    price:    '',
    imageUrl: '',
    notes:    '',
    source:   'title-tag',
  };
}

/* ── Reading the page without backtracking ───────────────────────────────
 * The page is whatever a signed-in person points this at, so it has to be
 * read in time that grows with its length and no faster. The patterns
 * these replaced (`<meta[^>]*…[^>]*content=…`, `<script[^>]*>[\s\S]*?…`)
 * retried from every "<meta " or "<script" when the rest never matched:
 * a 120 kB page of nothing but "<meta " held the function for 22
 * seconds, and a regex cannot be timed out from the same thread. Each
 * helper below walks the text once.
 */
const MAX_TAG = 2000;      // an opening tag longer than this is not one we want

/** `html` with every <name …>…</name> block replaced by a space. */
function stripBlocks(html, name) {
  const open = new RegExp(`<${name}\\b`, 'gi');
  const close = new RegExp(`</${name}\\s*>`, 'gi');
  let out = '';
  let pos = 0;
  let m;
  while ((m = open.exec(html))) {
    close.lastIndex = m.index;
    const c = close.exec(html);
    if (!c) break;                       // never closed: leave the rest as it is
    out += html.slice(pos, m.index) + ' ';
    pos = c.index + c[0].length;
    open.lastIndex = pos;
  }
  return out + html.slice(pos);
}

/** Every `<name …` opening tag (without its `>`), each at most MAX_TAG long. */
function openTags(html, name) {
  const out = [];
  const head = new RegExp(`^<${name}\\b`, 'i');
  // A tag cannot hold a ">", so each piece ends with at most one tag:
  // the text from its last "<".
  for (const piece of html.split('>')) {
    const lt = piece.lastIndexOf('<');
    if (lt < 0 || piece.length - lt > MAX_TAG) continue;
    const tag = piece.slice(lt);
    if (head.test(tag)) out.push(tag);
  }
  return out;
}

/** The text of the first <title> that has any. */
function titleText(html) {
  const open = /<title\b/gi;
  let m;
  for (let tries = 0; tries < 5 && (m = open.exec(html)); tries++) {
    const gt = html.indexOf('>', m.index);
    if (gt < 0) break;
    const lt = html.indexOf('<', gt + 1);
    if (lt > gt + 1 && /^<\/title\s*>/i.test(html.slice(lt, lt + 16))) return html.slice(gt + 1, lt).trim();
  }
  return '';
}

function extractAllJsonLd(html) {
  const blocks = [];
  const open = /<script\b/gi;
  const close = /<\/script\s*>/gi;
  let m;
  while (blocks.length < 20 && (m = open.exec(html))) {
    const gt = html.indexOf('>', m.index);
    if (gt < 0) break;
    if (gt - m.index > MAX_TAG) {
      // Every "<script" between here and that ">" is as far from it or
      // farther, so skip them together instead of measuring each.
      open.lastIndex = Math.max(open.lastIndex, gt - MAX_TAG);
      continue;
    }
    close.lastIndex = gt;
    const c = close.exec(html);
    if (!c) break;
    open.lastIndex = c.index + c[0].length;
    if (!/\btype\s*=\s*["']application\/ld\+json["']/i.test(html.slice(m.index, gt))) continue;
    try { blocks.push(JSON.parse(html.slice(gt + 1, c.index).trim())); }
    catch { /* malformed JSON-LD, skip */ }
  }
  return blocks;
}

// JSON-LD can be a single object, an array, or a @graph wrapper.
// Recursively find the first node with @type "Product".
function findProduct(node) {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProduct(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node !== 'object') return null;
  const t = node['@type'];
  if (t === 'Product' || (Array.isArray(t) && t.includes('Product'))) return node;
  if (node['@graph']) return findProduct(node['@graph']);
  return null;
}

function extractPrice(product) {
  const o = product.offers;
  if (!o) return null;
  if (Array.isArray(o)) {
    return { price: o[0]?.price, currency: o[0]?.priceCurrency };
  }
  if (typeof o === 'object') {
    return { price: o.price, currency: o.priceCurrency };
  }
  return null;
}

function formatPrice(p, urlObj) {
  if (!p || p.price == null) return '';
  return formatPriceParts(p.price, p.currency, urlObj);
}

function formatPriceParts(amount, currency, urlObj) {
  if (!amount) return '';
  const num = String(amount).trim();
  // Common currency symbols
  const sym = {
    GBP: '£', USD: '$', EUR: '€', AUD: 'A$', CAD: 'C$',
    JPY: '¥', INR: '₹',
  };
  // String(): JSON-LD is the page's own, and `"priceCurrency": 5` is legal JSON.
  let cur = String(currency || '').toUpperCase().trim();
  // Default to GBP for .uk hosts when not specified — matches user
  // expectation in the existing app copy.
  if (!cur && /\.uk$/.test(urlObj.hostname)) cur = 'GBP';
  if (sym[cur]) return sym[cur] + num;
  if (cur)      return cur + ' ' + num;
  return num;
}

function pickImage(field, urlObj) {
  if (!field) return '';
  if (typeof field === 'string') return toAbsoluteUrl(field, urlObj);
  if (Array.isArray(field)) {
    const first = field.find(Boolean);
    if (typeof first === 'string') return toAbsoluteUrl(first, urlObj);
    if (first && typeof first === 'object' && first.url) return toAbsoluteUrl(first.url, urlObj);
    return '';
  }
  if (typeof field === 'object' && field.url) return toAbsoluteUrl(field.url, urlObj);
  return '';
}

function toAbsoluteUrl(maybeRelative, urlObj) {
  // http(s) only: the page chooses this string and the app shows it as
  // an image, so `javascript:` or `data:` has no business coming back.
  try {
    const u = new URL(String(maybeRelative), urlObj.origin);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString() : '';
  } catch { return ''; }
}

function meta(tags, attrFragment) {
  // Single-quoted variant matched separately by the caller. The first
  // <meta> carrying attrFragment and a content="…", in either order.
  const want = attrFragment.toLowerCase();
  for (const tag of tags) {
    if (!tag.toLowerCase().includes(want)) continue;
    const m = tag.match(/\bcontent\s*=\s*"([^"]*)"/i);
    if (m && m[1].trim()) return m[1].trim();
  }
  return '';
}

function stringify(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  if (Array.isArray(v)) return v.find(x => typeof x === 'string')?.trim() || '';
  return '';
}

function truncate(s, n) {
  if (!s) return '';
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Numeric amount from a formatted price string ("£1,299.00" -> 1299). */
function priceToNumber(str) {
  if (str == null) return null;
  if (typeof str === 'number') return Number.isFinite(str) ? str : null;
  const m = String(str).replace(/[,\s]/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) ? n : null;
}

/** Currency symbol/code prefix of a formatted price, for re-rendering. */
function pricePrefix(str) {
  if (!str) return '';
  const m = String(str).match(/^[^\d-]*/);
  return m ? m[0].trim() : '';
}

module.exports = {
  FETCH_TIMEOUT_MS,
  MAX_HTML_BYTES,
  fetchWithTimeout,
  isBlockedHost,
  extractProductInfo,
  priceToNumber,
  pricePrefix,
};
