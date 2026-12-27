#!/usr/bin/env node
/**
 * The store build must not contain what is owner-only: Money (since
 * 2026-12-09) and the Upgrade section. A reviewer sees the whole binary, so
 * hiding is not enough; the code has to be absent.
 *
 *   node scripts/check-native-bundle.mjs [dir]     (default: dist-native)
 *
 * Build the bundle first with VITE_NATIVE_BUILD=true (CI's "Native bundle"
 * step does). Each marker below is a string that only the owner-only
 * screen itself draws, so finding one means its module came along.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || 'dist-native';
const MARKERS = [
  // Money: the savings board, the bills card, the money modals, pay day.
  ['Money', 'No contributions logged yet.'],
  ['Money', 'Add your recurring bills'],
  ['Money', 'Amount (£) — negative to subtract'],
  ['Money', 'Edit Savings Goal'],
  ['Money', 'Set your next pay day'],
  ['Money', 'Bonuses and one-offs'],
  ['Money', 'This is my first home'],
  ['Money', 'If it lands on a weekend'],
  // The Upgrade section (owner-only since it was built).
  ['Upgrade', 'Owner · Vantage'],
];

const files = [];
const walk = d => {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|css|html)$/.test(name)) files.push(p);
  }
};
try { walk(dir); } catch {
  console.error(`check-native-bundle: no build at ${dir}. Build it with VITE_NATIVE_BUILD=true first.`);
  process.exit(2);
}

const hits = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  for (const [area, m] of MARKERS) if (text.includes(m)) hits.push(`${area}: "${m}" in ${f}`);
}
if (hits.length) {
  console.error('check-native-bundle: owner-only code is in the store build:\n  ' + hits.join('\n  '));
  process.exit(1);
}
console.log(`check-native-bundle: ${files.length} files, none of ${MARKERS.length} owner-only markers present`);
