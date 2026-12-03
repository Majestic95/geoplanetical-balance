// LC7 function test: the monthly multilateral aid split gives no weight to a recipient the donor is at war with (the
// game's belligerency test: an active conflict in its hostilities phase, principal or co-belligerent on opposite sides)
// or sanctions (an active regime with the donor as sender), and the donor's budget goes to the other recipients by the
// same split. Since game 1.2.0 the split is a plan (eDA) cached per state and reused while relations, needs, GDPs,
// nuclear flags and budgets are unchanged; the patch adds its exclusion list to that reuse check, so a new sanction or
// war (or a peace) recomputes the plan. ivr, eDA, the plan-cache helpers (svr, tDA, Pfe), the patch's helper, SM, zPe
// and the armed-recipient factor (Dr.aid.nukeAidMult) are taken from the bundles; the budget, need, relations,
// rounding, split and sanctions-list helpers are stubbed.
// Also (2026-12-03): a sanction that is only an arms embargo (the game's one military-channel instrument, VN data) bars no aid.
// Usage: node mods/geoplanetical-balance/tests/lc7.test.mjs (from the repo root)
// Ported to build 27016717 (game 1.2.0); names and offsets in older comments are history.
import { readFileSync } from 'node:fs';
import { workspaceBuild as pinnedBuild, buildAll, bundlePath, MODS_DIR } from 'geoplanetical-modloader/patcher/build.mjs';
import { loadMods } from 'geoplanetical-modloader/patcher/mods.mjs';

const build = pinnedBuild();
const original = readFileSync(bundlePath(build, 'simulation-worker.bundle.js'), 'utf8');
const patched = buildAll(build, loadMods(MODS_DIR, { only: ['geoplanetical-balance'] })).get('simulation-worker.bundle.js').text;
let failures = 0, checks = 0;
const check = (ok, what, detail = '') => { checks++; if (!ok) { failures++; console.log(`FAIL ${what}${detail ? `: ${detail}` : ''}`); } };
const fnSrc = (text, name) => {
  const s = text.indexOf(`function ${name}(`);
  if (s < 0 || text.indexOf(`function ${name}(`, s + 1) >= 0) throw new Error(`${name}: not found once`);
  let depth = 0, i = text.indexOf('){', s) + 1;
  for (; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) break; }
  return text.slice(s, i + 1);
};
const zDecl = (text) => { const a = text.indexOf('jPe=new Set(['); if (a < 0) throw new Error('jPe missing'); return text.slice(a, text.indexOf('])', a) + 2); };
const src = (text) => `const ${zDecl(text)};var VRA=new WeakMap;` + fnSrc(text, 'SM') + fnSrc(text, 'zPe') +
  (text.includes('function __geobalAidExclusions(') ? fnSrc(text, '__geobalAidExclusions') : '') +
  fnSrc(text, 'svr') + fnSrc(text, 'tDA') + fnSrc(text, 'Pfe') + fnSrc(text, 'eDA') + fnSrc(text, 'ivr');
const NUKE = Number((/nukeAidMult:([\d.]+)/.exec(original) || [])[1]);
check(NUKE > 0 && NUKE < 1, 'the game reduces aid to nuclear-armed recipients', String(NUKE));
// The game's sanction instruments and their channels (data); the arms embargo is the one military-channel instrument.
const VN = (() => {
  const s = original.indexOf('instruments:{trade_embargo:{channel:');
  if (s < 0 || original.indexOf('instruments:{trade_embargo:{channel:', s + 1) >= 0) throw new Error('instrument table not found once');
  return Object.fromEntries([...original.slice(s, s + 4000).matchAll(/([a-z_]+):\{channel:"([a-z]+)"/g)].map((m) => [m[1], { channel: m[2] }]));
})();
check(VN.trade_arms?.channel === 'military' && VN.fin_assetfreeze?.channel === 'finance' && Object.values(VN).filter((v) => v.channel === 'military').length === 1,
  'game data: trade_arms is the only military-channel instrument', JSON.stringify(VN));
const load = (text) => new Function('Dr', 'WOe', 'rq', 'xt', 'IM', 'ZRA', 'ie', 'Mt', 'xr', 'kt', 'r7', 'VN', `${src(text)};return ivr;`)(
  { aid: { nukeAidMult: NUKE } },
  (c) => c.budget || 0,
  (c) => c.need || 0,
  (e, a, b) => e.rel?.[`${a.key}>${b.key}`] ?? 0,
  (e, a, b) => ({ value: e.rel?.[`${a.key}>${b.key}`] ?? 0 }),
  (x, lo, hi) => Math.max(lo, Math.min(hi, x)),
  (x) => Math.floor(x * 1e6) / 1e6,
  (total, w) => { const s = w.reduce((a, b) => a + b, 0); return w.map((x) => (s > 0 ? total * x / s : 0)); },
  (c) => !!c.armed,
  (a, b, c) => a * b / c,
  (e) => e.sanctions || [],
  VN,
);
check(original.includes('function eDA(') && !original.includes('__geobalAidExclusions'), 'original has the split without the exclusion');
const world = (opts = {}) => {
  const c = (key, extra) => ({ key, gdp: 100, need: 1, budget: 0, ...extra });
  const countries = new Map([['A', c('A', { budget: 10, need: 0 })], ['B', c('B')], ['C', c('C')], ['D', c('D')]]);
  countries.set('E', c('E'));
  if (opts.armed) countries.get(opts.armed).armed = true;
  const war = { id: 'w1', status: opts.warStatus || 'active', ...(opts.phase ? { settlement: { phase: opts.phase } } : {}),
    participants: { A: { side: 'A', role: 'principal' }, C: { side: 'B', role: opts.cRole || 'principal' }, E: { side: 'B', role: 'support' } } };
  return {
    countries,
    // a relations container so the game's relation-record cache (svr) and the plan cache are used
    relations: opts.noRelations ? undefined : new Map([['x', 1]]),
    conflicts: new Map([['w1', war]]),
    sanctions: opts.noSanctions ? [] : [{ sender: opts.reverse ? 'D' : 'A', target: opts.reverse ? 'A' : 'D' }],
    rel: { 'A>B': 0, 'A>C': -100, 'A>D': 0, 'A>E': 0 },
  };
};
const run = (impl, w) => { const out = {}; impl(w, 1, (d, r, amt) => { if (d.key === 'A') out[r.key] = (out[r.key] || 0) + amt; }); return out; };
const P = load(patched), O = load(original);
{
  const o = run(O, world()), p = run(P, world());
  check(o.C > 0 && o.D > 0, 'unmodded: the enemy and the sanctioned country receive aid', JSON.stringify(o));
  check(!(p.C > 0) && !(p.D > 0), 'patched: no aid to the enemy at war or the sanctioned country', JSON.stringify(p));
  const tot = (x) => Object.values(x).reduce((a, b) => a + b, 0);
  check(Math.abs(tot(p) - 10) < 1e-6 && Math.abs(tot(o) - 10) < 1e-6, 'with no armed recipient the budget is fully spent in both', `${tot(o)} ${tot(p)}`);
  check(p.E > 0, 'a country that only grants military access (role support) still receives aid', JSON.stringify(p));
  check(p.B > o.B, 'the remaining recipient gets the redistributed share', `${o.B} -> ${p.B}`);
  const nr = run(P, world({ noRelations: true }));
  check(JSON.stringify(nr) === JSON.stringify(p), 'same result on the uncached path (no relation records)', `${JSON.stringify(nr)} vs ${JSON.stringify(p)}`);
}
{
  const p = run(P, world({ warStatus: 'suspended' }));
  check(p.C > 0, 'a suspended war does not exclude the recipient', JSON.stringify(p));
  const cf = run(P, world({ phase: 'ceasefire' }));
  check(cf.C > 0, 'a war in a ceasefire phase does not exclude the recipient', JSON.stringify(cf));
  const co = run(P, world({ cRole: 'cobelligerent' }));
  check(!(co.C > 0), 'a co-belligerent on the other side is excluded', JSON.stringify(co));
  const ar = run(P, world({ armed: 'B' })), aro = run(O, world({ armed: 'B' }));
  check(ar.B > 0 && aro.B > 0, 'an armed recipient still gets its reduced share in both', JSON.stringify(ar));
  check(ar.B < run(P, world()).B, 'the armed-recipient reduction still applies after the exclusions', `${ar.B} < ${run(P, world()).B}`);
  const r = run(P, world({ reverse: true }));
  check(r.D > 0, 'sanctions imposed on the donor by the recipient do not exclude it', JSON.stringify(r));
  const n = run(P, world({ noSanctions: true, warStatus: 'ended' }));
  const o2 = run(O, world({ noSanctions: true, warStatus: 'ended' }));
  check(JSON.stringify(n) === JSON.stringify(o2), 'no war and no sanctions: identical split to the unmodded game', `${JSON.stringify(o2)} vs ${JSON.stringify(n)}`);
}
{
  // Plan cache: the same state object, unchanged relations, needs, GDPs and budgets. The game would reuse its plan;
  // a sanction or a war added (or a war ended) in between must change the split, and match a fresh state's split.
  const w = world({ noSanctions: true, warStatus: 'ended' });
  const before = run(P, w);
  check(before.D > 0 && before.C > 0, 'cache: first month pays both', JSON.stringify(before));
  check(JSON.stringify(run(P, w)) === JSON.stringify(before), 'cache: an unchanged state gives the same split', JSON.stringify(before));
  w.sanctions = [{ sender: 'A', target: 'D' }];
  const afterSanction = run(P, w);
  check(!(afterSanction.D > 0), 'cache: a new sanction stops aid next month although relations are unchanged', JSON.stringify(afterSanction));
  w.conflicts.get('w1').status = 'active';
  const afterWar = run(P, w);
  check(!(afterWar.C > 0), 'cache: a new war stops aid next month', JSON.stringify(afterWar));
  check(JSON.stringify(afterWar) === JSON.stringify(run(P, world())), 'cache: the reused-state split equals a fresh state (reload) split', JSON.stringify(afterWar));
  w.conflicts.get('w1').status = 'ended'; w.sanctions = [];
  check(JSON.stringify(run(P, w)) === JSON.stringify(before), 'cache: peace and lifted sanctions restore the split', JSON.stringify(run(P, w)));
  // An arms embargo alone does not stop aid (UN arms embargoes coexist with aid; N1 enrols most members with it alone);
  // any other instrument in the same regime does.
  w.sanctions = [{ sender: 'A', target: 'D', instruments: ['trade_arms'] }];
  check(run(P, w).D > 0, 'arms embargo alone: aid continues', JSON.stringify(run(P, w)));
  w.sanctions = [{ sender: 'A', target: 'D', instruments: ['trade_arms', 'fin_assetfreeze'] }];
  check(!(run(P, w).D > 0), 'arms embargo plus an asset freeze: no aid', JSON.stringify(run(P, w)));
  w.sanctions = [{ sender: 'A', target: 'D', instruments: ['trade_arms'] }, { sender: 'A', target: 'D', instruments: ['trade_embargo'] }];
  check(!(run(P, w).D > 0), 'a second regime with a trade embargo: no aid', JSON.stringify(run(P, w)));
  w.sanctions = [{ sender: 'A', target: 'D', instruments: ['trade_arms', 'fin_assetfreeze'], appliedInstruments: ['trade_arms'] }];
  check(run(P, w).D > 0, 'asset freeze suspended by relief, only the arms embargo in force: aid continues', JSON.stringify(run(P, w)));
  w.sanctions = [{ sender: 'A', target: 'D', instruments: ['fin_assetfreeze'], appliedInstruments: [] }];
  check(run(P, w).D > 0, 'every measure suspended by relief: aid continues', JSON.stringify(run(P, w)));
}
console.log(failures ? `${failures} of ${checks} checks failed` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
