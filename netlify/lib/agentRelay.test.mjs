/**
 * The agent relay, both ends: netlify/lib/agentRelay.mjs, its v2 entry, and
 * the plugin that posts to it (tools/agent-relay).
 *
 *   · refusals: 405, 503 (not configured), 401 (each key works for ONE
 *     method), 413, 400 — none reach the network;
 *   · an extra field is refused, so prompts or code can't be stored;
 *   · the board: what is shown, when helpers vanish, how often to ask;
 *   · the plugin, run as Claude Code runs it: secrets planted in every free
 *     text field of the hook input never leave the machine, notes are
 *     throttled, a refusal quietens it, and it never fails or prints.
 *
 * Every token and id here is INVENTED. Run: npm run check:agentrelay
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentRelayHandler, boardBody, parseNote, FIELDS, STATES, ACTS } from './agentRelay.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { noteFor, worthSending, sessionOf, projectOf, quote } = createRequire(import.meta.url)(join(root, 'tools/agent-relay/scripts/report.cjs'));
let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const deq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };

const POST = 'post_INVENTED_aaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const READ = 'read_INVENTED_bbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const ENV = {
  AGENT_RELAY_POST_TOKEN: POST, AGENT_RELAY_READ_TOKEN: READ,
  SUPABASE_URL: 'https://example-project.supabase.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
};
const configure = (over = {}) => {
  for (const k of [...Object.keys(ENV), 'VITE_SUPABASE_URL', 'SUPABASE_SECRET_KEY']) delete process.env[k];
  for (const [k, v] of Object.entries({ ...ENV, ...over })) if (v != null) process.env[k] = v;
};
configure();
const logged = [];
console.warn = (...a) => logged.push(a.join(' '));

const realFetch = globalThis.fetch;
let calls = [];
let answer = () => Response.json('ok');
globalThis.fetch = async (u, init) => { calls.push({ u: String(u), init }); return answer(); };

const NOTE = { session: 'session_01INVENTED', agent: '', project: 'vantage', place: 'cloud', state: 'working', act: 'write', detail: 'LoginForm.jsx', seq: 1798000000000 };
const post = (body, token = POST) => agentRelayHandler({ httpMethod: 'POST', headers: { 'x-agent-relay-token': token }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const get = (token = READ, now) => agentRelayHandler({ httpMethod: 'GET', headers: { 'x-agent-relay-token': token } }, now ? { now } : {});

// ── Refusals, none of which reach the network ────────────────────────
eq((await agentRelayHandler({ httpMethod: 'DELETE', headers: {} })).statusCode, 405, 'only GET and POST');
for (const over of [{ AGENT_RELAY_POST_TOKEN: null }, { AGENT_RELAY_READ_TOKEN: 'short' }, { AGENT_RELAY_READ_TOKEN: POST }, { SUPABASE_URL: null }, { SUPABASE_SERVICE_ROLE_KEY: null }]) {
  configure(over);
  eq((await post(NOTE)).statusCode, 503, `fails closed: ${Object.keys(over)[0]}`);
}
configure();
eq((await post(NOTE, READ)).statusCode, 401, 'the read key cannot post');
eq((await get(POST)).statusCode, 401, 'the post key cannot read');
eq((await get('')).statusCode, 401, 'no key');
eq((await agentRelayHandler({ httpMethod: 'GET', headers: { authorization: `Bearer ${READ}` } })).statusCode, 401, 'Authorization is not looked at');
eq((await post(`{"x":"${'a'.repeat(3000)}"}`)).statusCode, 413, 'too large');
for (const bad of ['', 'nope', '[]', 'null', { ...NOTE, prompt: 'x' }, { ...NOTE, command: 'x' }, { ...NOTE, session: 'x' }, { ...NOTE, session: 'a b c d e f g' },
  { ...NOTE, project: 'Has Space' }, { ...NOTE, place: 'moon' }, { ...NOTE, state: 'busy' }, { ...NOTE, act: 'dance' }, { ...NOTE, detail: 'src/a.js' },
  { ...NOTE, detail: 'two\nlines' }, { ...NOTE, detail: 'x'.repeat(81) }, { ...NOTE, detail: 7 }, { ...NOTE, seq: '1' }, { ...NOTE, seq: -1 }, { ...NOTE, agent: '../x' }]) {
  eq((await post(bad)).statusCode, 400, `refused: ${JSON.stringify(bad).slice(0, 60)}`);
}
eq(calls.length, 0, 'no refusal touched the network');

// ── A note is stored through the one function ─────────────────────────
{
  const r = await post(NOTE);
  eq(r.statusCode, 200, 'stored');
  eq(calls.length, 1, 'one call');
  ok(calls[0].u.endsWith('/rest/v1/rpc/agent_relay_post'), 'through agent_relay_post');
  deq(Object.keys(JSON.parse(calls[0].init.body)).sort(), FIELDS.map(f => `p_${f}`).sort(), 'exactly the allowed fields');
  answer = () => Response.json('older'); eq(JSON.parse((await post(NOTE)).body).result, 'older', 'an older note says so');
  answer = () => Response.json('full'); eq((await post(NOTE)).statusCode, 503, 'a full board refuses');
  answer = () => new Response('{}', { status: 404 }); eq((await post(NOTE)).statusCode, 503, 'before the SQL is run');
  eq((await get()).statusCode, 503, 'before the SQL is run (read)');
  answer = () => new Response('{}', { status: 500 }); eq((await get()).statusCode, 500, 'database trouble');
  const sql = readFileSync(join(root, 'supabase/agent_relay_2026_12.sql'), 'utf8');
  for (const s of STATES) ok(sql.includes(`'${s}'`), `the table allows ${s}`);
}

// ── The board ─────────────────────────────────────────────────────────
{
  const now = new Date('2026-12-28T12:00:00Z');
  const ago = s => new Date(now - s * 1000).toISOString();
  const row = (session, agent, state, seen, over = {}) => ({ session, agent, project: 'vantage', place: 'cloud', state, act: '', detail: '', since: ago(seen + 5), seen_at: ago(seen), secret: 'SENTINEL', ...over });
  const rows = [row('session_AAAA', '', 'working', 5), row('session_AAAA', 'h1', 'working', 9), row('session_AAAA', 'h2', 'working', 700), row('session_AAAA', 'h3', 'ended', 3),
    row('session_BBBB', '', 'resting', 50), row('session_BBBB', 'h4', 'working', 20), row('session_CCCC', '', 'ended', 1), row('local-uuid-1', '', 'waiting', 90, { place: 'local' })];
  const b = boardBody(rows, now);
  deq(b.agents.map(a => [a.session, a.helper]), [['session_AAAA', null], ['session_AAAA', 'h1'], ['session_BBBB', null], ['local-uuid-1', null]], 'ended, silent and orphaned helpers are left out');
  deq(Object.keys(b.agents[0]).sort(), ['act', 'detail', 'helper', 'place', 'project', 'seen', 'session', 'since', 'state', 'url'], 'exact fields');
  eq(b.agents[0].url, 'https://claude.ai/code/session_AAAA', 'a cloud agent links to its chat');
  eq(b.agents[3].url, null, 'a local one has no link');
  eq(b.pollAfter, 10, 'someone is working: ask again soon');
  eq(boardBody(rows.slice(4, 5), now).pollAfter, 60, 'nobody is: ask rarely');
  eq(boardBody([row('session_DDDD', '', 'working', 3600)], now).pollAfter, 60, 'silent for an hour is not working');
  answer = () => Response.json(rows); calls = [];
  const r = await get(READ, now);
  eq(r.statusCode, 200, 'read'); ok(!r.body.includes('SENTINEL'), 'copied field by field');
  eq(calls[0].init.method, 'GET', 'reading writes nothing');
}

// ── The plugin's reading of a hook ────────────────────────────────────
const S = 'SENTINEL-secret';
const hook = (hook_event_name, over = {}) => ({ session_id: '11111111-2222-3333-4444-555555555555', cwd: `/home/u/${S}`, hook_event_name, prompt: S, last_assistant_message: S, ...over });
const CASES = [
  [hook('SessionStart', { source: 'startup' }), 'resting', ''], [hook('UserPromptSubmit'), 'working', 'think'],
  [hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: `/x/${S}/a.js`, new_string: S } }), 'working', 'write', 'a.js'],
  [hook('PreToolUse', { tool_name: 'Read', tool_input: { file_path: `C:\\${S}\\b.md` } }), 'working', 'read', 'b.md'],
  [hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: S, description: S } }), 'working', 'run', ''],
  [hook('PreToolUse', { tool_name: 'Grep', tool_input: { pattern: S } }), 'working', 'read', ''],
  [hook('PreToolUse', { tool_name: 'WebFetch', tool_input: { url: S } }), 'working', 'web', ''],
  [hook('PreToolUse', { tool_name: 'mcp__Figma__get_screenshot', tool_input: { x: S } }), 'working', 'tool', 'get_screenshot'],
  [hook('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: [S] } }), 'waiting', 'question', ''],
  [hook('PermissionRequest', { tool_name: 'ExitPlanMode', tool_input: { plan: S } }), 'waiting', 'plan', ''],
  [hook('Notification', { notification_type: 'permission_prompt', message: S }), 'waiting', 'permission', ''],
  [hook('SubagentStart', { agent_id: 'a1', agent_type: S }), 'working', 'think'], [hook('SubagentStop', { agent_id: 'a1' }), 'ended', ''],
  [hook('Stop', { background_tasks: [] }), 'resting', ''], [hook('Stop', { background_tasks: [{ type: 'subagent', description: S }] }), 'working', 'helper'],
  [hook('Stop', { background_tasks: [{ type: 'shell', command: S }] }), 'resting', ''], [hook('StopFailure', { error: S }), 'waiting', 'error'],
  [hook('Interrupt'), 'resting', ''], [hook('SessionEnd', { reason: 'other' }), 'ended', ''],
];
for (const [input, state, act, detail = ''] of CASES) {
  const note = noteFor(input);
  deq(note, { state, act, detail }, `${input.hook_event_name} ${input.tool_name || ''}`);
  ok(ACTS.includes(act) && parseNote({ ...NOTE, ...note }), 'and the relay accepts it');
}
eq(noteFor(hook('PermissionRequest', { tool_name: 'Bash' })), null, 'a permission check may be approved without a person');
eq(noteFor(hook('SessionStart', { source: 'compact' })), null, 'compacting is not a rest');
eq(noteFor(hook('SessionEnd', { reason: 'clear' })), null, '/clear is not an end');
{
  const w = { state: 'working', act: 'read', seq: 1000 };
  const wk = { state: 'working', act: 'write' };
  eq(worthSending('PreToolUse', wk, w, 5000), false, 'still working: throttled');
  eq(worthSending('PreToolUse', wk, w, 31000), true, 'and sent again after 30 s');
  eq(worthSending('Stop', { state: 'resting', act: '' }, w, 1001), true, 'a change goes at once');
  eq(worthSending('PostToolUse', wk, w, 99999), false, 'a finished tool is no news');
  eq(worthSending('PostToolUse', wk, { state: 'waiting', seq: 1 }, 2), true, 'unless it was waiting for you');
  eq(worthSending('Stop', { state: 'resting', act: '' }, { ...w, quietUntil: 9000 }, 5000), false, 'quiet after a refusal');
  deq(sessionOf({ session_id: 'u' }, { CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01X' }), { session: 'session_01X', place: 'cloud' }, 'cloud id in link form');
  eq(quote('a"b\\c'), '"a\\"b\\\\c"', 'curl config quoting');
}

// ── The plugin run for real, against a local server ───────────────────
{
  const got = [];
  let status = 200;
  const srv = createServer((q, s) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { got.push({ h: q.headers, m: q.method, b }); s.statusCode = status; s.end('NOISE'); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const tmp = mkdtempSync(join(tmpdir(), 'relay-test-'));
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TMPDIR: tmp, TEMP: tmp, TMP: tmp, NO_PROXY: '127.0.0.1', AGENT_RELAY_URL: `http://127.0.0.1:${srv.address().port}/`, AGENT_RELAY_TOKEN: POST };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const run = input => new Promise(res => {
    const p = spawn(process.execPath, [join(root, 'tools/agent-relay/scripts/report.cjs')], { env });
    let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
    p.on('close', code => res({ code, out })); p.stdin.on('error', () => {}); p.stdin.end(typeof input === 'string' ? input : JSON.stringify(input));
  });
  const inp = (e, o) => hook(e, { cwd: tmp, ...o });
  deq(await run(inp('UserPromptSubmit')), { code: 0, out: '' }, 'silent, exit 0');
  eq(got.length, 1, 'one note'); eq(got[0].h['x-agent-relay-token'], POST, 'key in its header');
  ok(parseNote(JSON.parse(got[0].b)), 'a note the relay accepts');
  await run(inp('PreToolUse', { tool_name: 'Bash', tool_input: { command: S } })); eq(got.length, 1, 'throttled');
  await run(inp('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: [S] } })); eq(got.length, 2, 'waiting goes at once');
  await run(inp('Notification', { notification_type: 'permission_prompt', message: S })); eq(got.length, 2, 'and keeps its first reason');
  eq(JSON.parse(got[1].b).act, 'question', 'which was a question');
  await run(inp('PostToolUse', { tool_name: 'AskUserQuestion', tool_response: S })); eq(got.length, 3, 'and so does carrying on');
  status = 401; await run(inp('Stop', { background_tasks: [] })); eq(got.length, 4, 'refused');
  status = 200; await run(inp('UserPromptSubmit')); eq(got.length, 4, 'then quiet');
  deq(await run('not json'), { code: 0, out: '' }, 'bad input is silent too');
  ok(!got.some(g => g.b.includes('SENTINEL')), 'nothing private left the machine');
  srv.close(); rmSync(tmp, { recursive: true, force: true });
}

// ── Which project: a cloud session can start above its repositories ───
{
  const top = mkdtempSync(join(tmpdir(), 'relay-proj-'));
  const repo = name => {
    const d = join(top, name); mkdirSync(join(d, 'src'), { recursive: true }); writeFileSync(join(d, 'src', 'a.js'), '');
    const git = (...a) => assert.equal(spawnSync('git', ['-C', d, ...a]).status, 0, a.join(' '));
    git('init', '-q'); git('remote', 'add', 'origin', `https://example.invalid/owner/${name}.git`);
    return d;
  };
  eq(projectOf({ cwd: top }, top).sure, false, 'no repository: the folder name, and look again');
  const one = repo('One');
  deq(projectOf({}, join(one, 'src')), { project: 'one', sure: true }, 'inside a repository');
  deq(projectOf({ cwd: top }, top), { project: 'one', sure: true }, 'the only repository below');
  const two = repo('two');
  eq(projectOf({ cwd: top }, top).sure, false, 'two below: not a guess');
  deq(projectOf({ cwd: top, tool_input: { file_path: join(two, 'src', 'a.js') } }, top), { project: 'two', sure: true }, 'until a file says which');
  rmSync(top, { recursive: true, force: true });
}

// ── The entry and the hook file ───────────────────────────────────────
{
  const mod = await import('../functions/agent-relay.mjs');
  deq(mod.config, { rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ['ip', 'domain'] } }, 'rate limit');
  eq(mod.handler, undefined, 'no v1 export');
  answer = () => Response.json('ok');
  const r = await mod.default(new Request('https://x.invalid/.netlify/functions/agent-relay', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Agent-Relay-Token': POST }, body: JSON.stringify(NOTE) }), {});
  eq(r.status, 200, 'through the adapter');
  const { hooks } = JSON.parse(readFileSync(join(root, 'tools/agent-relay/hooks/hooks.json'), 'utf8'));
  for (const [e, groups] of Object.entries(hooks)) {
    for (const h of groups.flatMap(g => g.hooks)) ok(h.async === true || e === 'SessionEnd', `${e} never holds the agent up`);
    ok(noteFor(hook(e, { tool_name: 'AskUserQuestion' })), `${e} is handled`);
  }
}
ok(!logged.join('\n').match(/INVENTED/), 'no key or id in the logs');
globalThis.fetch = realFetch;
console.log(`check:agentrelay — ${n} checks passed`);
