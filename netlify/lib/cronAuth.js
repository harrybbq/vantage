/**
 * Authorisation for functions that are meant to be run by the SCHEDULER,
 * not by whoever finds the URL.
 *
 * Four functions here hold the service-role key and act on every user —
 * push-dispatch, snapshot-ratings, whoop-cron, oura-cron — and three of
 * them had no caller check at all. push-dispatch had one, but it read:
 *
 *   const isScheduled = !event.httpMethod || event.httpMethod === 'GET';
 *
 * so a plain GET was classified as a scheduled run and skipped the
 * secret entirely. The shared secret only ever guarded POST, which is
 * the one method an attacker has no reason to use.
 *
 * What actually distinguishes a scheduled run: Netlify invokes these
 * internally, so `event.httpMethod` is absent — a shape no HTTP client
 * can produce — and documents a `next_run` field in the body. Either
 * signal is accepted, so this keeps working whichever shape the
 * platform sends. Anything else is an ordinary web request and needs
 * the secret.
 *
 * Netlify does not currently route public HTTP to scheduled functions,
 * which is why this is defence in depth rather than an emergency. It
 * stops that being the only thing standing between the open internet
 * and a service-role loop over every account.
 */

const { timingSafeEqual } = require('crypto');

/** Constant-time compare that tolerates unequal lengths. */
function safeEqual(a, b) {
  const A = Buffer.from(String(a ?? ''));
  const B = Buffer.from(String(b ?? ''));
  if (A.length !== B.length) return false;
  try { return timingSafeEqual(A, B); } catch { return false; }
}

/**
 * True when this looks like the platform's own invocation.
 *
 * ── The `next_run` branch (item 48) — kept, on purpose ────────────────
 * The audit asked for it to be deleted, because any HTTP client can
 * POST `{"next_run":"x"}`. It stays until the platform's own shape is
 * confirmed, because deleting the branch Netlify actually uses would
 * silently stop push-dispatch, snapshot-ratings, the wearable crons and
 * settle-leagues: requireScheduler would 401 every scheduled run.
 *
 * What was checked (2026-09-30): no @netlify/functions or netlify-cli
 * is installed in this repo, so there is no primary source to read
 * here. What Netlify's docs are understood to say — UNVERIFIED from
 * this repo:
 *   · a scheduled invocation of a v1 `handler` arrives as a POST whose
 *     body is JSON with a `next_run` timestamp;
 *   · scheduled functions run only on the published deploy and are not
 *     invokable through their URL in production (local testing goes
 *     through `netlify functions:invoke`, which forges the same body).
 * netlify-cli's local emulation also sends `User-Agent: Netlify
 * Clockwork` and, in some versions, an `x-nf-event: schedule` header.
 * Neither is a platform-only signal: a user agent is set by the
 * client, and nothing documented says Netlify strips an inbound
 * `x-nf-event` from public requests. Requiring either would only add a
 * way to break the crons, so the logic below is UNCHANGED.
 *
 * The real guard is the second bullet: if scheduled functions are not
 * URL-reachable in production, this branch is unreachable by an
 * attacker. To confirm before launch, harmlessly: a plain GET (no
 * body, no secret) to /.netlify/functions/snapshot-ratings on the live
 * site. This function's own `{"error":"unauthorized"}` means the URL
 * reaches it, and this branch must then be gated on a secret (or the
 * crons moved to v2 `config.schedule`); anything else from Netlify
 * means it does not. Don't probe with a next_run body — if reachable,
 * that runs the job.
 */
function isSchedulerInvocation(event) {
  if (!event || !event.httpMethod) return true;
  try {
    if (JSON.parse(event.body || '{}')?.next_run) return true;
  } catch { /* not JSON — an ordinary request */ }
  return false;
}

/**
 * → null when the caller may proceed, or a ready-to-return 401.
 *
 * `secretEnv` names the env var holding the manual-trigger secret. When
 * it isn't set, manual triggering is simply unavailable — refusing is
 * the safe default for an endpoint that writes as the service role.
 */
function requireScheduler(event, CORS, secretEnv = 'CRON_SECRET') {
  if (isSchedulerInvocation(event)) return null;

  const expected = process.env[secretEnv];
  const h = event.headers || {};
  const provided = h['x-cron-secret'] || h['X-Cron-Secret']
    || h['x-dispatch-secret'] || h['X-Dispatch-Secret'];

  if (expected && provided && safeEqual(provided, expected)) return null;

  // Logged so a genuine scheduled run that got rejected is visible in
  // the function log rather than failing silently forever.
  console.warn(`[cronAuth] rejected ${event.httpMethod} invocation; ` +
    `${expected ? 'secret missing or wrong' : `${secretEnv} not configured`}`);

  return {
    statusCode: 401,
    headers: CORS,
    body: JSON.stringify({ error: 'unauthorized' }),
  };
}

/**
 * → true only when the request carries the manual-trigger secret.
 *
 * requireScheduler lets a request through on EITHER the secret or the
 * scheduler's own body shape, and that shape is not proof of anything
 * (see the long note above). So a parameter that changes WHAT a job does
 * (which week to settle, whether to skip the once-a-day check) is read
 * only when this says yes. The schedule itself sends no parameters, so
 * nothing about a scheduled run changes.
 */
function hasCronSecret(event, secretEnv = 'CRON_SECRET') {
  const expected = process.env[secretEnv];
  const h = (event && event.headers) || {};
  const provided = h['x-cron-secret'] || h['X-Cron-Secret']
    || h['x-dispatch-secret'] || h['X-Dispatch-Secret'];
  return !!(expected && provided && safeEqual(provided, expected));
}

module.exports = { requireScheduler, isSchedulerInvocation, hasCronSecret, safeEqual };
