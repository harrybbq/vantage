/**
 * agent-relay — v2 entry for the noticeboard between the owner's coding
 * agents and JUBLIS. Everything is in netlify/lib/agentRelay.mjs (auth,
 * the allowed fields, the shape); this file only wraps it so Netlify can
 * apply a per-IP rate limit before the function runs (v1Adapter.mjs).
 *
 * 240 requests / 60 s per IP: several cloud sessions can share an
 * address, and each sends at most one note per 30 s while nothing changes.
 * The config must stay a literal object (Netlify reads it statically).
 */
import { adapt } from '../lib/v1Adapter.mjs';
import { handler } from '../lib/agentRelay.mjs';

export const config = {
  rateLimit: {
    windowLimit: 240,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};

export default adapt(handler);
