/**
 * gym-week — v2 entry for the owner's read-only muscle tally for JUBLIS.
 * Everything is in netlify/lib/gymWeek.mjs (auth, the one read, the
 * shape); this file only wraps it so Netlify can apply a per-IP rate
 * limit before the function runs (see netlify/lib/v1Adapter.mjs).
 *
 * ESM on purpose: it imports weekView from src/lib/lifts, which the
 * CommonJS functions cannot, so the numbers are the Lifts panel's own.
 *
 * 60 requests / 60 s per IP: far above what one dashboard polls, and a
 * flood of bad tokens is refused by Netlify (429) before it costs an
 * invocation. No `path`: the URL stays /.netlify/functions/gym-week.
 * The config must stay a literal object (Netlify reads it statically).
 */
import { adapt } from '../lib/v1Adapter.mjs';
import { handler } from '../lib/gymWeek.mjs';

export const config = {
  rateLimit: {
    windowLimit: 60,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};

export default adapt(handler);
