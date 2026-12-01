// The page reader behind shop auto-fill and the price check. Two things
// are held here: it still finds what it found before, and a page built
// to make it slow cannot (the old patterns took 22 seconds on 120 kB of
// "<meta ").   node netlify/lib/productPage.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { extractProductInfo } = require('./productPage.js');

let n = 0;
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };
const u = new URL('https://shop.example.co.uk/p/1');
const read = html => extractProductInfo(html, u);

// ── What it reads ──
let r = read('<html><head><title>T</title><script>var a = "<meta property=\\"og:title\\" content=\\"wrong\\">";</script>'
  + '<meta property="og:title" content="Blue Mug"><meta content="/img/mug.jpg" property="og:image">'
  + '<meta property="product:price:amount" content="12.50"><meta property="og:description" content="A mug"></head></html>');
eq([r.source, r.name, r.price, r.imageUrl, r.notes], ['open-graph', 'Blue Mug', '£12.50', 'https://shop.example.co.uk/img/mug.jpg', 'A mug'],
  'open graph, either attribute order, a tag inside a script ignored, .uk means pounds');
eq(read("<meta property='og:title' content=\"Single\">").name, 'Single', 'single-quoted property');
r = read('<meta name="twitter:title" content="Tw"><meta name="twitter:image" content="javascript:alert(1)">');
eq([r.source, r.name, r.imageUrl], ['twitter', 'Tw', ''], 'twitter card; an image that is not http(s) is dropped');
eq(read('<html><head><TITLE lang=en> Just a title </TITLE></head></html>').name, 'Just a title', 'title fallback');
r = read('<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"LD","image":["https://cdn.example/x.png"],"offers":{"price":9.99,"priceCurrency":"EUR"},"description":"d"}]}</script>');
eq([r.source, r.name, r.price, r.imageUrl], ['json-ld', 'LD', '€9.99', 'https://cdn.example/x.png'], 'json-ld product in a @graph');
eq(read('<SCRIPT TYPE="application/ld+json">{"@type":"Product","name":"LD2","offers":[{"price":"3"}]}</SCRIPT >').price, '£3', 'json-ld, upper case, offers as a list');
// A page may say anything in its own JSON: a number where a code belongs used to throw.
eq(read('<script type="application/ld+json">{"@type":"Product","name":"N","offers":{"price":1,"priceCurrency":5}}</script>').name, 'N', 'a numeric currency does not throw');

// ── What it will not be slowed by ──
const hostile = {
  'unclosed <meta, 1 MB': '<meta '.repeat(166000),
  'unclosed <script>, 640 kB': '<script>'.repeat(80000),
  '<script with one far ">", 1 MB': '<script '.repeat(125000) + '>',
  '<title with one far ">", 1 MB': '<title '.repeat(140000) + '>x',
  'long padded <meta tags': ('<meta property="og:title" ' + ' '.repeat(1900) + '>').repeat(500),
  'many empty scripts': '<script></script>'.repeat(60000),
};
for (const [name, html] of Object.entries(hostile)) {
  const t = Date.now();
  read(html);
  const ms = Date.now() - t;
  eq(ms < 1500, true, `${name}: ${ms} ms`);
}

console.log(`✓ product page — ${n} checks`);
