/**
 * Netlify function: news-today
 *
 * Today's headlines for the News widget, optionally filtered by a search
 * term (Pro).
 *
 * HEADLINES AND LINKS ONLY. News APIs licence the headline, a short
 * snippet and a link to the source — not the article body. So this
 * returns exactly that and the widget opens the publisher's page. Do
 * not add full-text fetching or in-app article rendering here; that is
 * a licensing question, not a feature request.
 *
 * Fail-soft with no key, like the food-search sources — answers
 * `{ configured: false }` so the widget shows a setup hint rather than
 * an error, and adding the key later needs no code change.
 *
 * Env:
 *   GNEWS_API_KEY — free tier, headlines + links
 *
 * Cost control: the free tiers here are small (order of 100 calls/day),
 * so the module-scope cache is doing real work, not micro-optimising.
 * Cache is keyed by query so one user's "cars" search can't serve
 * another user the wrong headlines.
 */

const { requireUser, underLimit, tooMany } = require('../requireUser');
const { isPaidUser } = require('../freeAllowance');
const { isOwnerEmail } = require('../owner');
const { withinDailyCap } = require('../dailyCap');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

const CACHE_MS = 10 * 60_000;    // headlines don't change minute to minute
const MAX_ITEMS = 12;
const cache = new Map();         // queryKey -> { at, items }

// What the widget promises, decided here and not in the browser: a free
// account gets the top headlines, four of them; the topic filter and the
// longer list are Pro (NewsWidget.jsx FREE_ITEMS / PRO_ITEMS). Before
// this the server gave both to anyone signed in, and a free account
// could spend the shared GNews allowance on its own searches.
const FREE_ITEMS = 4;
// A topic search that is not already cached is a call on a small shared
// daily allowance, so one account gets a fixed number of them a day.
const TOPIC_SEARCHES_PER_DAY = 30;
// Module-scope so a hub that opens the widget repeatedly does not read
// profiles each time. Short for "free": someone who has just gone Pro
// should not wait long for the filter.
const tierCache = new Map();     // userId -> { at, paid }
async function isPro(auth) {
  if (isOwnerEmail(auth.email)) return true;
  const hit = tierCache.get(auth.userId);
  if (hit && Date.now() - hit.at < (hit.paid ? 10 * 60_000 : 60_000)) return hit.paid;
  const paid = await isPaidUser(auth.userId);
  tierCache.set(auth.userId, { at: Date.now(), paid });
  if (tierCache.size > 2000) tierCache.clear();
  return paid;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'method not allowed' }) };
  }

  const auth = await requireUser(event, CORS);
  if (auth.error) return auth.error;
  if (!underLimit('news', auth.userId, 20)) return tooMany(CORS);

  const key = process.env.GNEWS_API_KEY;
  if (!key) {
    // Name the variable, never its value. This is the difference
    // between "you haven't set it" and "you set it but scoped it to
    // Builds, so the function can't see it" — indistinguishable from
    // the outside otherwise.
    // Report the NAMES the runtime can see that look related, never a
    // value. This separates the three failures that look identical
    // from outside: not created, created but scoped to Builds so the
    // function can't read it, or created under a name with a typo.
    const nearby = Object.keys(process.env)
      .filter(k => /NEWS|GNEWS|FINNHUB/i.test(k))
      .sort();
    // The names go to the function log, never the response — a public
    // endpoint listing our environment variables is a map for anyone.
    console.warn('news-today: GNEWS_API_KEY not visible to the function; related names:', nearby.join(', ') || 'none');
    return {
      statusCode: 200, headers: CORS,
      body: JSON.stringify({ configured: false }),
    };
  }

  // Trimmed and length-capped: it goes into a URL, and an unbounded
  // string from the client is how you end up proxying someone else's
  // query string into an upstream request.
  const pro = await isPro(auth);
  const q = pro ? String(event.queryStringParameters?.q || '').trim().slice(0, 60) : '';
  const shown = items => (pro ? items : items.slice(0, FREE_ITEMS));
  const lang = 'en';
  const cacheKey = `${lang}:${q.toLowerCase()}`;

  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return {
      statusCode: 200,
      headers: { ...CORS, 'Cache-Control': 'no-store' },
      body: JSON.stringify({ configured: true, cached: true, query: q, items: shown(hit.items), capped: !pro && hit.items.length > FREE_ITEMS }),
    };
  }

  if (q && !(await withinDailyCap('news-topic', auth.userId, TOPIC_SEARCHES_PER_DAY))) return tooMany(CORS);

  const base = q
    ? `https://gnews.io/api/v4/search?q=${encodeURIComponent(q)}&sortby=publishedAt`
    : 'https://gnews.io/api/v4/top-headlines?category=general';
  const url = `${base}&lang=${lang}&max=${MAX_ITEMS}&apikey=${encodeURIComponent(key)}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      // Pass through what the provider actually said. Collapsing 403 and
      // 429 into "quota" was wrong: 403 covers a rejected key, a plan
      // that doesn't allow the endpoint, and a spent allowance, and
      // reporting all three as "quota used up" sent us looking at usage
      // for a key that had never been called. The body carries GNews's
      // own explanation — truncated, since it goes on screen.
      let upstream = '';
      try { upstream = (await res.text()).slice(0, 300); } catch { /* no body */ }
      let detail = '';
      try {
        const j = JSON.parse(upstream);
        detail = Array.isArray(j?.errors) ? j.errors.join('; ') : (j?.message || '');
      } catch { detail = upstream; }
      // The provider's explanation goes to the log; the client gets
      // the status, which is enough to tell a quota from a bad key.
      console.error('news-today: upstream', res.status, detail || '');
      return {
        statusCode: 502, headers: CORS,
        body: JSON.stringify({
          error: res.status === 429 ? 'rate-limited' : 'upstream',
          status: res.status,
        }),
      };
    }
    const data = await res.json();
    const items = (Array.isArray(data?.articles) ? data.articles : [])
      .map(a => ({
        title: a?.title || '',
        url: /^https?:\/\//i.test(a?.url || '') ? a.url : null,   // only ever emit http(s)
        source: a?.source?.name || '',
        publishedAt: a?.publishedAt || null,
        image: /^https:\/\//i.test(a?.image || '') ? a.image : null,
      }))
      .filter(a => a.title && a.url)
      .slice(0, MAX_ITEMS);

    cache.set(cacheKey, { at: Date.now(), items });
    if (cache.size > 100) for (const [k, v] of cache) if (Date.now() - v.at > CACHE_MS) cache.delete(k);

    return {
      statusCode: 200,
      headers: { ...CORS, 'Cache-Control': 'no-store' },
      body: JSON.stringify({ configured: true, query: q, items: shown(items), capped: !pro && items.length > FREE_ITEMS }),
    };
  } catch (e) {
    console.error('news-today: unreachable', e?.message);
    return { statusCode: 504, headers: CORS, body: JSON.stringify({ error: 'unreachable' }) };
  }
};
