/**
 * Claude Code hook → one short note to the agent relay.
 *
 * Sends: session id, helper id, repository name, cloud/local, state, kind
 * of work, and a FILE NAME (no folder) or a tool name. Never the prompt, a
 * command, file contents, a question's text or the agent's reply: they are
 * in the hook's input and are not read into the note.
 *
 * Runs in the background and must never get in the agent's way: every
 * failure is silent, exit code always 0, nothing on stdout. While a state
 * lasts it sends one note per 30 s; after a refusal it stays quiet for two
 * minutes.
 *
 * curl does the sending because it honours HTTPS_PROXY, which is how a
 * cloud environment attaches the key (a network secret). On a PC the key
 * comes from AGENT_RELAY_TOKEN and goes to curl on stdin, never argv.
 */
'use strict';
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const URL_DEFAULT = 'https://vantagevision.netlify.app/.netlify/functions/agent-relay';
const REPEAT_MS = 30000;
const BACKOFF_MS = 120000;

const KIND = {
  Read: 'read', Grep: 'read', Glob: 'read', LS: 'read', NotebookRead: 'read',
  Edit: 'write', Write: 'write', MultiEdit: 'write', NotebookEdit: 'write',
  Bash: 'run', PowerShell: 'run', Monitor: 'run',
  WebFetch: 'web', WebSearch: 'web', Agent: 'helper', Task: 'helper', Workflow: 'helper',
};
const ASKS = { AskUserQuestion: 'question', ExitPlanMode: 'plan' };
const HELPERS = new Set(['subagent', 'workflow', 'teammate', 'cloud session']);
const WAITERS = new Set(['PostToolUse', 'PostToolUseFailure', 'PermissionDenied']);

const clean = s => String(s).replace(/[\p{C}\p{Zl}\p{Zp}/\\]/gu, '').slice(0, 80);

/** Hook input → { state, act, detail }, or null when it says nothing new. */
function noteFor(input) {
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  switch (input.hook_event_name) {
    case 'SessionStart': return input.source === 'compact' ? null : { state: 'resting', act: '', detail: '' };
    case 'UserPromptSubmit': return { state: 'working', act: 'think', detail: '' };
    case 'PreToolUse': {
      if (ASKS[tool]) return { state: 'waiting', act: ASKS[tool], detail: '' };
      const act = KIND[tool] || 'tool';
      const file = input.tool_input && (input.tool_input.file_path || input.tool_input.notebook_path);
      if (file && (act === 'read' || act === 'write')) return { state: 'working', act, detail: clean(String(file).split(/[/\\]/).pop()) };
      return { state: 'working', act, detail: act === 'tool' ? clean(tool.split('__').pop()) : '' };
    }
    // Fires for every check, also ones approved without a person. Only a
    // question or a plan is certain to be waiting for one; for the rest the
    // permission_prompt notification says so, once the prompt has stood ~6 s.
    case 'PermissionRequest': return ASKS[tool] ? { state: 'waiting', act: ASKS[tool], detail: '' } : null;
    case 'Notification': return { state: 'waiting', act: input.notification_type === 'elicitation_dialog' ? 'question' : 'permission', detail: '' };
    case 'PostToolUse': case 'PostToolUseFailure': case 'PermissionDenied': return { state: 'working', act: 'think', detail: '' };
    case 'SubagentStart': return { state: 'working', act: 'think', detail: '' };
    case 'SubagentStop': return { state: 'ended', act: '', detail: '' };
    case 'Stop': {
      const busy = Array.isArray(input.background_tasks) && input.background_tasks.some(t => t && HELPERS.has(t.type));
      return busy ? { state: 'working', act: 'helper', detail: '' } : { state: 'resting', act: '', detail: '' };
    }
    case 'StopFailure': return { state: 'waiting', act: 'error', detail: '' };
    case 'Interrupt': return { state: 'resting', act: '', detail: '' };
    case 'SessionEnd': return input.reason === 'clear' ? null : { state: 'ended', act: '', detail: '' };
    default: return null;
  }
}

/** Is it worth sending, given the last note sent for this agent? */
function worthSending(event, note, last, seq) {
  if (!last) return !WAITERS.has(event);
  if (last.quietUntil > seq) return false;
  // A finished tool matters only as "no longer waiting for you".
  if (WAITERS.has(event)) return last.state === 'waiting';
  if (note.state !== last.state) return true;
  // "Waiting" keeps its first reason: the notification that follows a
  // question calls it a permission.
  if (note.state === 'waiting') return false;
  if (note.state !== 'working') return note.act !== last.act;
  return seq - last.seq >= REPEAT_MS;
}

const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 40);

/** The repository a folder is in, by its remote's name (else its folder's), or ''. */
function repoOf(dir) {
  const git = (...a) => {
    const r = spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8', timeout: 1000, windowsHide: true });
    return r.status === 0 ? r.stdout.trim() : '';
  };
  try {
    const top = git('rev-parse', '--show-toplevel');
    if (!top) return '';
    const url = git('remote', 'get-url', 'origin').replace(/\/+$/, '');
    return slug(url.split(/[/:\\]/).pop().replace(/\.git$/i, '') || path.basename(top));
  } catch { return ''; }
}

/**
 * { project, sure }. A cloud session can start in the folder ABOVE its
 * repositories: then it is the repository of the file in hand, or the only
 * one there. Not sure means look again next time.
 */
function projectOf(input, start) {
  const t = input.tool_input || {};
  const file = t.file_path || t.notebook_path;
  const dirs = [start, input.cwd, file && path.isAbsolute(String(file)) && path.dirname(String(file))];
  for (const d of dirs) {
    const name = d && repoOf(d);
    if (name) return { project: name, sure: true };
  }
  try {
    const kids = fs.readdirSync(start, { withFileTypes: true })
      .filter(k => k.isDirectory() && fs.existsSync(path.join(start, k.name, '.git')));
    const name = kids.length === 1 && repoOf(path.join(start, kids[0].name));
    if (name) return { project: name, sure: true };
  } catch { /* unreadable: the folder name does */ }
  return { project: slug(path.basename(start || '')) || 'unknown', sure: false };
}

/** Which session this is, the same id for as long as it lives. */
function sessionOf(input, env) {
  const remote = env.CLAUDE_CODE_REMOTE === 'true' && env.CLAUDE_CODE_REMOTE_SESSION_ID;
  return remote ? { session: remote.replace(/^cse_/, 'session_'), place: 'cloud' } : { session: String(input.session_id || ''), place: 'local' };
}

const quote = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

function send(note, env, seconds) {
  const token = String(env.AGENT_RELAY_TOKEN || '').trim();
  const lines = [
    `url = ${quote(env.AGENT_RELAY_URL || URL_DEFAULT)}`,
    'header = "Content-Type: application/json"',
    ...(/^[\x21-\x7e]+$/.test(token) ? [`header = ${quote(`X-Agent-Relay-Token: ${token}`)}`] : []),
    `data-raw = ${quote(JSON.stringify(note))}`,
  ];
  const r = spawnSync('curl', ['-q', '-sS', '--max-time', String(seconds), '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-w', '%{http_code}', '-K', '-'],
    { input: `${lines.join('\n')}\n`, encoding: 'utf8', windowsHide: true });
  return /^2\d\d$/.test(String(r.stdout || '').trim());
}

function main() {
  const seq = Date.now();
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const note = noteFor(input);
  if (!note) return;
  const env = process.env;
  const { session, place } = sessionOf(input, env);
  const agent = String(input.agent_id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(session)) return;

  const dir = path.join(os.tmpdir(), 'agent-relay');
  const file = path.join(dir, `${session}.${agent || 'main'}.json`);
  const readLast = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const last = readLast();
  if (!worthSending(input.hook_event_name, note, last, seq)) return;

  const { project, sure } = last && last.sure ? last : projectOf(input, env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
  const save = extra => {
    // Hooks overlap: an older one must not overwrite what a newer one wrote.
    const cur = readLast();
    if (cur && cur.seq > seq) return;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify({ seq, state: note.state, act: note.act, project, sure, ...extra }), { mode: 0o600 });
  };
  save({});
  const ok = send({ session, agent, project, place, ...note, seq }, env, input.hook_event_name === 'SessionEnd' ? 1.4 : 6);
  if (!ok) save({ state: '', quietUntil: seq + BACKOFF_MS });
}

if (require.main === module) {
  try { main(); } catch { /* never the agent's problem */ }
  process.exitCode = 0;
}
module.exports = { noteFor, worthSending, sessionOf, projectOf, quote };
