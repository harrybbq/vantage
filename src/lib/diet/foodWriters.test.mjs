// Run: node src/lib/diet/foodWriters.test.mjs
//
// Health counts food days from nutrition_daily_summary, on the server and in
// the app (lib/ratings/rules.js). So every place that puts food into
// nutrition_log, or takes it out, has to bring that day's summary up to date,
// and a read that failed must never be taken for a day with nothing in it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const root = fileURLToPath(new URL('../../..', import.meta.url));

// ── Who writes, and how each one refreshes the day ──
{
  const WRITERS = {
    'src/lib/diet/quickLog.js': /nutrition_daily_summary'\)\.upsert/,                       // logFoodEntry: the hub, the Track panel, the meal library
    'src/components/NutritionSection.jsx': /await recalcSummary\(date\)/,                    // again, remove, put back
    'src/hooks/useFoodForm.js': /onSaved\?\.\(\)/,                                          // the host refreshes: checked below
    'src/components/FoodLogList.jsx': /onDelete\?\.\(entry\.id\)/,                         // the same
  };
  const files = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
  const found = [];
  for (const f of files(join(root, 'src'))) {
    if (!/\.(jsx?|mjs)$/.test(f) || /\.test\.mjs$/.test(f)) continue;
    const text = readFileSync(f, 'utf8');
    if (/from\(\s*'nutrition_log'\s*\)\s*\.(insert|update|upsert|delete)\b/.test(text)) found.push(relative(root, f));
  }
  eq(found.sort(), Object.keys(WRITERS).sort(), 'a new writer: log through logFoodEntry (lib/diet/quickLog.js), or refresh the summary and add it here');
  for (const [f, how] of Object.entries(WRITERS)) { assert.match(readFileSync(join(root, f), 'utf8'), how, f); n++; }
  const host = readFileSync(join(root, 'src/components/NutritionSection.jsx'), 'utf8');
  const writes = host.match(/from\('nutrition_log'\)\.(insert|delete)/g).length, refreshed = host.match(/await recalcSummary\(date\)/g).length;
  eq(refreshed, writes, 'the section refreshes once for each write');
  for (const m of host.matchAll(/onSaved=\{([^}]*)\}/g)) { assert.match(m[1], /recalcSummary\((date|changed\.log_date)\)/, 'and after either form saves'); n++; }
  assert.match(host, /if \(changed\) \{ await recalcSummary\(changed\.log_date\);[^}]*\} else recalcSummary\(date\);/, 'a corrected row refreshes the day it is on, a new one the day in view'); n++;
}

// ── The day's sum, run for real against a stand-in database ──
{
  const source = readFileSync(join(root, 'src/hooks/useNutrition.js'), 'utf8')
    .replace(/^import .*'react';$/m, 'const useState = v => [v, x => globalThis.__set.push(x)], useEffect = () => {}, useCallback = f => f, useRef = v => ({ current: v });')
    .replace(/^import .*'\.\.\/lib\/supabase';$/m, 'const supabase = globalThis.__db;')
    .replace(/^import .*helpers';$/m, "const getTodayStr = () => '2026-12-30';")
    .replace(/^import .*bus';$/m, 'const tellFoodDay = (...a) => globalThis.__told.push(a);')
    .replace(/^import .*daySummary';$/m, 'const refreshDaySummary = id => globalThis.__hub.push(id);');
  let answer; const did = [];
  globalThis.__set = []; globalThis.__told = []; globalThis.__hub = [];
  globalThis.__db = { from: table => {
    const q = { op: 'read' }, chain = new Proxy({}, { get: (_, k) => k === 'then'
      ? (res, rej) => { did.push(`${q.op} ${table}`); return Promise.resolve(q.op === 'read' ? answer : { data: { ok: 1 } }).then(res, rej); }
      : () => { if (k === 'delete' || k === 'upsert') q.op = k; return chain; } });
    return chain;
  } };
  const { useNutrition } = await import('data:text/javascript,' + encodeURIComponent(source));
  const { recalcSummary } = useNutrition('u1', '2026-12-30');
  const run = async a => { answer = a; did.length = 0; globalThis.__set.length = 0; globalThis.__told.length = 0; globalThis.__hub.length = 0; await recalcSummary('2026-12-30'); return [...did]; };

  eq(await run({ data: null, error: { message: 'Failed to fetch' } }), ['read nutrition_log'], 'a failed read deletes nothing');
  eq([globalThis.__set.length, globalThis.__told.length], [0, 0], 'leaves the page as it was, and does not tell Health the day is empty');
  eq(await run({ data: [], error: null }), ['read nutrition_log', 'delete nutrition_daily_summary'], 'a day that really is empty loses its summary');
  eq(globalThis.__told, [['2026-12-30', 0]]);
  eq(globalThis.__hub, ['u1'], 'and the Hub forgets the copy of the day it kept');
  eq(await run({ data: [{ calories: 300 }, { calories: 200 }], error: null }), ['read nutrition_log', 'upsert nutrition_daily_summary']);
  eq(globalThis.__told, [['2026-12-30', 2]]);
  eq(globalThis.__hub, ['u1'], 'the Hub reads a logged day again');
}

console.log(`food writers: ${n} checks passed`);
