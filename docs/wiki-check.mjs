import {stages,paceNames} from '../src/solaro/motion.js';
import {rivieraURL} from '../src/solaro/routes.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wiki = path.join(root, 'public/wiki');
const html = readFileSync(path.join(wiki, 'index.html'), 'utf8');
const css = readFileSync(path.join(wiki, 'wiki.css'), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(ids.length, new Set(ids).size, 'Duplicate IDs');
assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, 'Exactly one h1');
assert.match(html, /<html lang="en">/);
assert.match(html, /name="viewport"/);
assert.match(html, /class="skip-link" href="#guide"/);
assert.match(html, /<main id="guide" tabindex="-1">/);
assert.doesNotMatch(html, /Test Track|[?&]track=|classic|autoplay/i);
for (const phrase of ['Start run', 'Watch', 'Last split', 'practice', '10-character room code', '2–4 drivers', 'Car contact is on', 'IP address', 'Arcade', ...paceNames]) {
  assert(html.includes(phrase), 'Missing guide topic '+phrase);
}
const headings = [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)]
  .map(match => match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
assert.equal(headings.length, new Set(headings).size, 'Use distinct topic/task headings');
assert.match(css, /:focus-visible/);
assert.doesNotMatch(html, /<(?:script|iframe|object|embed|form|base)\b|\bon[a-z]+\s*=|\b(?:srcdoc|target|style|http-equiv)\s*=|\bsrc(?:set)?\s*=|localStorage\.|sessionStorage\./i, 'Keep the text guide inert and links in the same tab');
assert.doesNotMatch(html, /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-f]+;)/i, 'Escape HTML ampersands, including query separators');
const art = '../solaro/riviera.webp';
assert(existsSync(path.resolve(wiki,art)));
assert(css.includes("url('"+art+"')"));
assert.doesNotMatch(css.replace("url('"+art+"')",''), /@import\b|url\s*\(|expression\s*\(/i);
const links = new Set(['./wiki.css?v=riviera-1','../']);
for (const [, href] of html.matchAll(/\bhref="([^"]+)"/g)) {
  if (href.startsWith('#')) assert(ids.includes(href.slice(1)), 'Missing anchor '+href);
  else assert(links.has(href), 'Unexpected destination '+href);
}
assert(existsSync(path.join(root,'index.html')));
assert(html.includes('href="../"'));
assert.equal(stages.length,3);
for (const stage of stages) {
  assert(html.includes('<h3>'+stage.name+'</h3>'));
  assert(html.includes((stage.length/1000).toFixed(2)+' km · '+stage.time));
}

const base='https://pazneria.github.io/racegpt/';
for(const search of ['?classic=1','?autoplay&track=jump-speedcheck&driver=search-37275',
    '?track=test-track-b&arcadeStart=1&arcadeSession=33&arcadeParentOrigin=https%3A%2F%2Fpazneria.github.io',
    '?qa&showcase&inputOverlay&return=arcade']){
  assert.equal(rivieraURL(base+search),base);
  assert.equal(rivieraURL(base+search+'&ref=friend#room=ABCDEF2345'),base+'?ref=friend#room=ABCDEF2345');
}
assert.equal(rivieraURL(base+'#room=ABCDEF2345'),base+'#room=ABCDEF2345');
console.log('Riviera guide, course facts, old game links and room invites passed.');
