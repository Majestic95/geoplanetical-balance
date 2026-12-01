// V5 function test: the migration distance kernel (wpr in build 27016717) is 0.1 + 0.9/(1 + km/1000), 2 for a land
// neighbour, 0.55 with no position, and the destination weight in the flow builder (Ppr, the 1.1.8 migration rework
// with visa rooms, age and work factors) uses it without a square root. wpr and the distance (Ipr) come from both
// bundles and run with the centroid lookup (UfA) stubbed; Ppr is checked on its source text only (its behaviour, with
// rooms and rounds, is left to a headless probe).
// Usage: node mods/geoplanetical-balance/tests/v5.test.mjs (from the repo root)
// Ported to build 27016717 (game 1.2.0); names and offsets in older comments are history.
import { readFileSync } from 'node:fs';
import { workspaceBuild as pinnedBuild, buildAll, bundlePath, MODS_DIR } from 'geoplanetical-modloader/patcher/build.mjs';
import { loadMods } from 'geoplanetical-modloader/patcher/mods.mjs';

const build = pinnedBuild();
const original = readFileSync(bundlePath(build, 'simulation-worker.bundle.js'), 'utf8');
const patched = buildAll(build, loadMods(MODS_DIR, { only: ['geoplanetical-balance'] })).get('simulation-worker.bundle.js').text;
let failures = 0, checks = 0;
const check = (ok, what, detail = '') => { checks++; if (!ok) { failures++; console.log(`FAIL ${what}${detail ? `: ${detail}` : ''}`); } else console.log(`ok ${what}${detail ? ` (${detail})` : ''}`); };
const fnSrc = (text, name) => {
  const s = text.indexOf(`function ${name}(`);
  if (s < 0 || text.indexOf(`function ${name}(`, s + 1) >= 0) throw new Error(`${name}: not found once`);
  let depth = 0, i = text.indexOf('){', s) + 1;
  for (; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) break; }
  return text.slice(s, i + 1);
};
const ro = (e, t = 0) => (Number.isFinite(Number(e)) ? Number(e) : t);
const load = (text) => new Function('ro', 'UfA', `const rpr=6371;${fnSrc(text, 'Ipr')}${fnSrc(text, 'wpr')};return {TAr:wpr,DAr:Ipr};`)(
  ro, (e, c) => c.pos || null);
if (!/[,\s]rpr=6371[,;]/.test(original)) throw new Error('earth radius constant changed');
const P = load(patched), O = load(original);
// Points on the equator: 1 degree of longitude = 111.19 km.
const at = (km) => [km / 111.19492664455873, 0];
const world = { world: { adjacency: { A: ['N'] } } };
const A = { key: 'A', pos: at(0) };
const dest = (key, km) => ({ key, pos: km == null ? null : at(km) });
const k = (km) => 0.1 + 0.9 / (1 + km / 1000);
for (const km of [500, 1400, 3000, 7000, 12000]) {
  const w = P.TAr(world, A, dest('X', km));
  check(Math.abs(w - k(km)) < 1e-6, `kernel at ${km} km`, w.toFixed(3));
}
check(P.TAr(world, A, dest('N', 300)) === 2 && O.TAr(world, A, dest('N', 300)) === 9, 'neighbour 2 (game 9)');
check(P.TAr(world, A, dest('X', null)) === 0.55 && P.TAr(world, A, { key: 'Y' }) === 0.55 && O.TAr(world, A, dest('X', null)) === 1, 'no position: 0.55 (game 1)');
const ratio = (T) => T(world, A, dest('X', 1400)) / T(world, A, dest('X', 7000));
check(Math.sqrt(ratio(O.TAr)) < 1.4, 'original weight ratio 1,400 vs 7,000 km under 1.4 (rooted)', Math.sqrt(ratio(O.TAr)).toFixed(2));
check(ratio(P.TAr) > 2.1 && ratio(P.TAr) < 2.4, 'patched ratio about 2.2', ratio(P.TAr).toFixed(2));
// Ppr: the destination weight multiplies the kernel itself in the patched bundle and its square root in the original;
// the kernel has this one caller.
{
  const pp = fnSrc(patched, 'Ppr'), po = fnSrc(original, 'Ppr');
  check(pp.includes('Y=Na(L._pullW)*O*te*') && !pp.includes('Math.sqrt(te)'), 'patched Ppr weights by the kernel, unrooted');
  check(po.includes('Y=Na(L._pullW)*O*Math.sqrt(te)*'), 'original Ppr weights by the rooted kernel');
  check(pp.includes('te=wpr(e,U,L)') && (patched.match(/(?<![\w$.])wpr\(/g) || []).length === 2, 'wpr has one caller (Ppr) besides its definition');
}
console.log(failures ? `${failures} of ${checks} checks failed` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
