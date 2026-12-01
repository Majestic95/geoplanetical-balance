// P5/W6, P6, W8 and SM2 function test: code cut from the patched and the original bundle, run with stubs.
// Usage: node mods/geoplanetical-balance/tests/p5-p6-w8-sm2.test.mjs
// Ported to build 27016717 (game 1.2.0); names and offsets in older comments are history.
import { readFileSync } from 'node:fs';
import { workspaceBuild as pinnedBuild, buildAll, bundlePath, MODS_DIR } from 'geoplanetical-modloader/patcher/build.mjs';
import { loadMods } from 'geoplanetical-modloader/patcher/mods.mjs';

const build = pinnedBuild();
const original = readFileSync(bundlePath(build, 'simulation-worker.bundle.js'), 'utf8');
const patched = buildAll(build, loadMods(MODS_DIR, { only: ['geoplanetical-balance'] })).get('simulation-worker.bundle.js').text;
let failures = 0, checks = 0;
const check = (ok, what, detail = '') => { checks++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); if (!ok) failures++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const between = (text, from, to, max = 4000) => {
  const i = text.indexOf(from), j = text.indexOf(to, i);
  if (i < 0 || j < 0 || j - i > max) throw new Error(`${from} not found`);
  return text.slice(i, j + to.length);
};
const clamp = (A, B, Q) => Math.max(B, Math.min(Q, A));
const qg = (A, B = 0) => Number.isFinite(A) ? A : B;

// P6: the election input (goA, as A1 left it; e5e on build 27016717) and the appeal multiplier.
const goA = text => new Function('$ye', 'ar', `${between(text, 'function e5e(e,t){', ':0)}')}; return e5e;`)((A, B) => B.gap, qg);
const P = goA(patched);
const land = (o = {}) => ({ gap: 1, _growthGap0: 1, approval: 50, geobalApprovalRef365: 50, ...o });
check(P({ day: 100 }, land({ approval: 10 })) === 0, 'P6: first year: approval does not count');
check(P({ day: 400 }, land()) === 0, 'P6: approval at its reference: nothing added');
check(near(P({ day: 400 }, land({ approval: 30 })), -1), 'P6: 20 points down: -1');
check(near(P({ day: 400 }, land({ approval: 70 })), 1), 'P6: 20 points up: +1');
check(near(P({ day: 400 }, land({ approval: 0 })), -2) && near(P({ day: 400 }, land({ approval: 100 })), 2), 'P6: held at +/-2');
check(P({ day: 400 }, land({ geobalApprovalRef365: undefined, approval: 10 })) === 0, 'P6: no reference yet: nothing added');
check(near(P({ day: 400 }, land({ gap: -1, _growthGap0: 1, approval: 30 })), -3), 'P6: adds to the growth term');
// Scale, through the multiplier A1 left in kPA.
{
  const m = patched.match(/l=\(__gbG=>__gbG>=0\?1\+__gbG\*oTr:Math\.max\(\.5,1\+__gbG\*oTr\*1\.5\)\)/);
  check(!!m, 'P6: A1\'s multiplier is still there');
  const mult = g => (g >= 0 ? 1 + g * 0.08 : Math.max(0.5, 1 + g * 0.08 * 1.5));
  check(near(mult(-1), 0.88) && near(mult(1), 1.08), 'P6: 20 points down costs about 12% of appeal, up gains 8%');
  const callers = (patched.match(/(?<![\w$.])e5e\(e,t\)/g) || []).length;
  check(callers === 4, 'P6: the definition and the three election readers', String(callers));
}
// The reference is set once, a year in, in the anchor step.
{
  const set = new Function('e', 't', 'ar', 'a', 'Zye', between(patched, '(e.day|0)>=365&&t.geobalApprovalRef365==null', 't._apprAnchor=ar(t.approval)-a,t._apprModel=Zye)', 300));
  const b = { approval: 44, _apprAnchor: 1 };
  set({ day: 300 }, b, qg, 0, 2); check(b.geobalApprovalRef365 === undefined, 'P6: not set in the first year');
  set({ day: 365 }, b, qg, 0, 2); check(b.geobalApprovalRef365 === 44, 'P6: set at a year');
  b.approval = 10; set({ day: 900 }, b, qg, 0, 2); check(b.geobalApprovalRef365 === 44, 'P6: not moved afterwards');
  const fresh = { approval: 44 }; set({ day: 0 }, fresh, qg, 5, 2); check(fresh._apprAnchor === 39, 'P6: the anchor step still works');
}

// P5/W6: the war terms (game 1.2.0: the role weighting only; the game's own early-exhaustion rally replaced the patch's).
const Ng = text => new Function('v3', 'Ao', 'V1', `${between(text, 'function szr(e,t){', 'exhaustion:A?a/A:0' + (text === patched ? ',weight:__geobalW}}' : '}}'))}; return szr;`)(A => A.wars, (C, B) => ['principal', 'cobelligerent'].includes(C.participants?.[B]?.role), clamp); // stand-in for Ao, which counts principals and co-belligerents
const NP = Ng(patched), NV = Ng(original);
const war = o => ({ status: 'active', aggressorKey: 'a', startDay: 100, mode: 'x', coalitions: { A: { exhaustion: 20 }, B: { exhaustion: 40 } }, participants: { a: { side: 'A', role: 'principal' }, d: { side: 'B', role: 'principal' }, s: { side: 'B', role: 'support' }, h: { side: 'A', role: 'cobelligerent' }, j: { side: 'B', role: 'cobelligerent' } }, ...o });
check(/function Ao\(e,t\)\{return Je\(e,"A"\)\.includes\(t\)\|\|Je\(e,"B"\)\.includes\(t\)\}/.test(patched) && /\["principal","cobelligerent"\]/.test(patched), 'P5: the stand-in for Ao follows the game\'s own filter');
const read = (key, day = 100, wars = [war({})]) => NP({ wars, day }, key);
check(near(read('a').weight, 1), 'P5: the aggressor pays in full');
check(near(read('d').weight, 0.7), 'P5: the attacked side pays 70%');
check(Object.keys(read('d')).sort().join() === 'count,exhaustion,weight', 'P5: no rally of the patch\'s own (game 1.2.0 rallies through early exhaustion)', Object.keys(read('d')).join());
check(read('s').count === 0 && read('s').weight === 0, 'P5: a support role is not counted as at war, as before');
check(near(read('h').weight, 0.7), 'P5: an ally of the aggressor pays 70%');
check(near(read('j').weight, 0.7), 'P5: an ally of the attacked pays 70%');
check(near(read('d', 100, [war({ aggressorKey: undefined })]).weight, 0.7), 'P5: no aggressor recorded: 70%');
check(near(read('d', 100, [war({}), war({ startDay: 10 })]).weight, 1.4), 'P5: two wars add');
check(read('x').count === 0 && read('x').weight === 0, 'P5: at peace: nothing');
check(/function RH\(e,t,A=null\)\{let a=e\?\.participants\?\.\[e\?\.aggressorKey\|\|e\?\._aggressor\]\?\.side;if\(!\(a&&a!==t\)\)return 1;/.test(patched), 'P5: the game\'s own early-exhaustion rally for the attacked side is still there');
check(read('d').count === NV({ wars: [war({})], day: 100 }, 'd').count && read('d').exhaustion === NV({ wars: [war({})], day: 100 }, 'd').exhaustion, 'P5: count and exhaustion as the original');
{
  const TAIL = ',ci.security,"military","war",r)';
  const term = (text, from) => { const s = text.slice(text.indexOf(from)); return new Function('r', `return ${between(s, '"war",-r.', TAIL, 300).slice(6, -TAIL.length)}`); };
  const AP = 'c+=ui(a,"culture_spending"', ST = 'd+=ui(a,"stability.base"';
  const ap = term(patched, AP), apV = term(original, AP), st = term(patched, ST), stV = term(original, ST);
  const d = read('d');
  check(near(ap(d), -0.7 * 7 - 40 * 0.1), 'P5: approval term for the attacked', ap(d).toFixed(2));
  check(near(apV({ count: 1, exhaustion: 40 }), -7 - 4), 'P5 original: the same -7 for everyone');
  check(near(st(d), -0.7 * 5 - 40 * 0.08), 'P5: stability term for the attacked', st(d).toFixed(2));
  check(near(stV({ count: 1, exhaustion: 40 }), -5 - 3.2), 'P5 original: the same -5 for everyone');
  check(near(ap(read('a')), apV({ count: 1, exhaustion: 20 })), 'P5: the aggressor pays what the original charged');
  check(ap(read('x')) === 0, 'P5: at peace: nothing');
}

// W8: the pace and the target, through the patched lines and the game's own war helpers (stubbed for membership).
const w8 = new Function('v3', 'Ao', 'SM', `${between(patched, 'function __geobalW8(A,B){', 'pace:.18*e}}')}; return __geobalW8;`)(A => A.wars || [], (C, k) => C.members.includes(k), C => C.status === 'active');
const line = text => between(text, 'E=d.budgetGdpPct+c-d.desireGdpPct', 'l.competence*.06', 300);
const pace = (text, h) => (D, A, comp = 0.5, budget = 3) => new Function('d', 'c', 's', 'l', 'e', '__geobalW8', '__geobalW9', `let ${line(text)};return{I:E,n:B}`)({ budgetGdpPct: budget, desireGdpPct: 0 }, 0, D, { competence: comp }, A, h, () => 0); // W9's war-time fiscal cut is tested in w9.test.mjs
const WP = pace(patched, w8), WV = pace(original, null);
const prov = (pop, occ) => ({ __pop: pop, __occupier: occ });
const at = (provs, fighting = true) => ({ key: 'k', activeHostilities: fighting, atWar: fighting, provs });
const warOf = (startDay, o = {}) => ({ status: 'active', members: ['k'], startDay, ...o });
const sim8 = (day, wars) => ({ day, wars });
check(near(WP({ key: 'k', atWar: true, activeHostilities: false, provs: [prov(10)] }, sim8(100, [warOf(100)])).I, 3), 'W8: at war but in a ceasefire: no rise');
check(/A\.atWar=[\w$]+\(e,t\),A\.activeHostilities=[\w$]+\(e,t\)/.test(patched), 'W8: the game still keeps the flag');
check(WP(at([prov(10)], false), sim8(100, [])).I === 3 && near(WP(at([prov(10)], false), sim8(100, [])).n, 0.1), 'W8: at peace: unchanged');
check(near(WV(at([prov(10)]), sim8(100, [warOf(100)])).n, 0.1), 'W8 original: the same slow pace at war (the bug)');
check(near(WP(at([prov(10)]), sim8(100, [warOf(100)])).n, 0.28), 'W8: a new war: about three times the rate');
check(near(WP(at([prov(10)]), sim8(100, [warOf(100)])).I, 5), 'W8: a new war with nobody occupied: 2 points higher');
check(near(WP(at([prov(9), prov(1, 'u')]), sim8(100, [warOf(100)])).I, 3 + 8), 'W8: a tenth occupied: 8 points higher');
check(near(WP(at([prov(0, 'u'), prov(1, 'u')]), sim8(100, [warOf(100)])).I, 3 + 15), 'W8: held at 15');
check(near(WP(at([prov(10, 'k')]), sim8(100, [warOf(100)])).I, 5), 'W8: its own occupier mark does not count');
check(near(WP(at([prov(10)]), sim8(100 + 1095, [warOf(100)])).I, 4) && near(WP(at([prov(10)]), sim8(100 + 1095, [warOf(100)])).n, 0.19), 'W8: three years on: target and pace extras halve');
check(near(WP(at([prov(0, 'u'), prov(1, 'u')]), sim8(100 + 3285, [warOf(100)])).I, 3 + 15 / 8), 'W8: nine years on: an eighth');
check(near(WP(at([prov(10)]), sim8(1095, [warOf(0, { preT0DurationDays: 1095 })])).I, 3 + 2 * 0.25), 'W8: years of war before the start count');
check(near(WP(at([prov(10)]), sim8(2000, [warOf(0), warOf(2000)])).I, 5), 'W8: a new war brings the effort back');
check(near(WP(at([prov(10)]), sim8(2000, [])).I, 5), 'W8: no war record at all: treated as new, no throw');
check(near(WP(at([prov(10)]), sim8(1095, [warOf(0), warOf(1000, { status: 'suspended' })])).I, 4), 'W8: a younger war in ceasefire does not bring the effort back');
check(near(WP(at([prov(10)]), sim8(2190, [warOf(0, { status: 'suspended' })])).I, 5), 'W8: a war only in ceasefire is not counted, so no age applies if the flag is still up');
check(near(WP(at([prov(10)]), sim8(1095, [warOf(0), warOf(1000, { members: ['z'] })])).I, 4), 'W8: another country\'s younger war does not count');
check(near(WP(at([]), sim8(100, [])).I, 5) && near(WP({ key: 'k', activeHostilities: true }, sim8(100, [])).I, 5), 'W8: no provinces: no throw');
check(/function v3\(e,t\)\{/.test(patched) && /function Ao\(e,t\)\{/.test(patched) && /function SM\(e\)\{/.test(patched), 'W8: the war helpers still exist');
check(/function Wv\(e,t,A=null\)/.test(patched) && /m=Wv\(bE\.mil,/.test(patched), 'W8: the line\'s own limits still apply');
check(/if\([\w$]+\(e,s,l\.rivalArms\),A&&\([^;]*\),!s\.forces\.aiBudgetAnchor&&!s\.forces\.forcePlan\?\.strategy\)continue;/.test(patched), 'W8 timing: since game 1.2.0 no AI defence budget moves before the first force-plan review or an anchor');

// SM2.
const SM = new Function(`${between(patched, 'function __geobalSM2(A,B){', 'w/B.geobalContestRef365))}')}; return __geobalSM2;`)();
const actor = (host, cells, status = 'active') => ({ hostKey: host, status, strategy: { territorialEscalation: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, { economicActivityIndex: v }])) } });
const sim = (actors, day = 400) => ({ day, nonStateActors: new Map(actors.map((x, i) => [`a${i}`, x])) });
const land2 = (o = {}) => ({ key: 'k', provs: [{ __provKey: 'p1', __pop: 1 }, { __provKey: 'p2', __pop: 3 }], ...o });
{
  const b = land2();
  check(SM(sim([actor('k', { p1: 0.6 })], 100), b) === 1 && b.geobalContestRef365 === undefined, 'SM2: first year: no effect and no reference');
  check(near(SM(sim([actor('k', { p1: 0.6 })]), b), 1) && near(b.geobalContestRef365, 0.9), 'SM2: at a year: the existing conflict is the reference, so its output stays');
  check(near(SM(sim([actor('k', { p1: 0.6, p2: 0.8 })]), b), (1 - 0.1 - 0.15) / 0.9), 'SM2: a worsening conflict lowers output by population');
  check(near(SM(sim([]), b), 1), 'SM2: conflict ended: back to 1, never above');
  const c = land2();
  check(near(SM(sim([]), c), 1) && c.geobalContestRef365 === 1, 'SM2: a quiet country: 1');
  check(near(SM(sim([actor('k', { p2: 0.55 })]), c), 1 - 3 * 0.45 / 4), 'SM2: three quarters of the people in a province at the floor');
  const d = land2({ geobalContestRef365: 1 });
  check(near(SM(sim([actor('k', { p1: 0.9 }), actor('k', { p1: 0.6 })]), d), 1 - 0.4 / 4), 'SM2: two groups in a province: the lower activity');
  check(near(SM(sim([actor('k', { p1: 0.6 }, 'dissolved')]), d), 1 - 0.4 / 4), 'SM2: a dissolved group\'s record counts until it recovers, so output does not jump back');
  check(near(SM(sim([actor('z', { p1: 0.6 })]), d), 1), 'SM2: another country\'s group does not count');
  check(near(SM(sim([actor('k', { elsewhere: 0.6 })]), d), 1), 'SM2: a province no longer held does not count');
  check(near(SM(sim([actor('k', { p1: NaN })]), d), 1), 'SM2: a bad value does not count');
  check(SM(sim([actor('k', { p1: 0.6 })]), { key: 'k', provs: [] }) === 1 && SM(sim([]), { key: 'k' }) === 1, 'SM2: no provinces: 1');
  const e = land2({ geobalContestRef365: 1 }), order1 = SM(sim([actor('k', { p1: 0.7, p2: 0.8 })]), e), order2 = SM(sim([actor('k', { p2: 0.8, p1: 0.7 })]), e);
  check(order1 === order2, 'SM2: the result does not depend on record order');
  const f = { key: 'k', provs: [{ __provKey: 'p1', __pop: 1 }], geobalContestRef365: 0.1 };
  check(SM(sim([actor('k', { p1: 0.55 })]), f) === 1, 'SM2: a reference below today cannot raise output');
}
check(/let __geobalC=__geobalSM2\(e,s\);/.test(patched) && /provinceSupplyFactor\[ogo\.get\(d\.id\)\.index\]=E\*__geobalC\}/.test(patched), 'SM2: it reaches the supply factor for every good');
check(/province:Za\(a\.provinceSupplyFactor\?\.\[A\]/.test(patched) && /b=e\.provinceSupplyFactor&&Number\.isFinite\(e\.provinceSupplyFactor\[t\]\)\?e\.provinceSupplyFactor\[t\]/.test(patched), 'SM2: the supply model still reads that factor');
check(!original.includes('__geobalSM2'), 'SM2 original: nothing reads the activity index');

console.log(failures ? `${failures} of ${checks} checks FAILED` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
