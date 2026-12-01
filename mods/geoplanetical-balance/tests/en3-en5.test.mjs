// EN3 and EN5 function test. EN3: the field and mine speed-up divisor is 2 (was 5), so build and ramp months are 2.5
// times the game's and the shortest build is 6 months. EN5: the AI extraction need adds the output of the owner's oil
// and gas fields lost before a replacement could come online (decline over the game's own lead time for a new field,
// month by month as the game's field update moves it, and fields whose reserves, drawn at that output, run out within
// it), less output still to come from ramping fields (netted against
// pending projects like the other terms), and the AI project score charges payback over the field's own profile
// instead of interest only. Code is taken from both bundles (the profile table, SHr and MP are the game's own); the
// rest is stubbed. Negative
// control: the original code gives the old numbers. Usage: node mods/geoplanetical-balance/tests/en3-en5.test.mjs
// (from the repo root)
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
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

// ---- EN3: evaluate the profile table and divisors from each bundle.
const profiles = (text) => {
  const s = text.indexOf('={conventional:{build:30,');
  const start = text.lastIndexOf('var ', s);
  const e = text.indexOf(';', text.indexOf('Math.ceil(12/', s));
  const m = /var (\w+)=\{conventional/.exec(text.slice(start, s + 20));
  const bx = /,(\w+)=Object\.freeze\(Object\.fromEntries\(Object\.entries\(/.exec(text.slice(start, e));
  const blo = /,(\w+)=Math\.ceil\(12\/(\w+)\)$/.exec(text.slice(start, e));
  if (!m || !bx || !blo) throw new Error('profile block not recognised');
  return new Function(`${text.slice(start, e)};return {Bx:${bx[1]},Blo:${blo[1]},F:${blo[2]}};`)();
};
const P3 = profiles(patched), O3 = profiles(original);
check(O3.F === 5 && O3.Bx.deepwater.build === 72 / 5 && O3.Blo === 3, 'original: divisor 5, deepwater 14.4 months, shortest build 3', `${O3.Bx.deepwater.build}`);
check(P3.F === 2 && P3.Bx.deepwater.build === 36 && P3.Bx.conventional.build === 15 && P3.Blo === 6, 'patched: divisor 2, deepwater 36 months, conventional 15, shortest 6');
check(P3.Bx.deepwater.ramp === 18 && P3.Bx.mine.ramp === 30 / 4 && O3.Bx.mine.ramp === 30 / 10, 'ramps: fields /2, mines /4 (were /5 and /10)');
check(P3.Bx.deepwater.decline === O3.Bx.deepwater.decline && P3.Bx.deepwater.plateau === O3.Bx.deepwater.plateau, 'plateau and decline unchanged');

// ---- EN5: the sustaining need (redesigned for build 27016717: the game removed its 40%-depletion curve, so a field
// counts as lost when its reserves run out within the game's own lead time for a new field of its kind; that lead
// time also replaces the fixed 24-month horizon for profile decline).
check(!original.includes('__geobalWellDecline') && !original.includes('__geobalCapitalRecovery'), 'original has neither helper (negative control)');
const Dd = (e) => Math.max(0, Number.isFinite(e) ? e : 0);
const Xr = (f) => (!f || f.online === false || f.phase === 'depleted' ? 0 : Math.max(0, f.flow || 0));
const ym = () => 1, tE = (e, s, a) => Math.max(0, a || 0) * 2; // 2 prod units per flow unit
const qmt = new Set(['oil', 'gas']), Kc = new Set(['oil', 'gas', 'coal', 'lithium']);
const IDX = { oil: 0, gas: 1, coal: 2, lithium: 3 }, Jt = (s) => IDX[s], Sna = [1, 0.93, 1, 1];
const h0e = (we, i) => we.cap[i];
// The game's own profile lookup (SHr, over the patched profile table), field-type rule (MP) and clamp; war risk (Mf)
// and the licensing law's extra months (wL) are stubbed from the country.
const SHr = new Function('xO', `${fnSrc(patched, 'SHr')};return SHr;`)(P3.Bx);
const MP = new Function(`${fnSrc(original, 'MP')};return MP;`)();
const xCt = (e, t, A) => Math.max(t, Math.min(A, e));
const Mf = (e, k) => !!e.war?.[k], wL = (c) => ({ open: true, monthsDelta: c.lawDelta || 0 });
const leadSrc = (text) => (text.includes('__geobalFieldLead') ? fnSrc(text, '__geobalFieldLead') : '');
const needSrc = (text) => (text.includes('__geobalWellDecline') ? fnSrc(text, '__geobalWellDecline') : 'function __geobalWellDecline(){return 0}');
const loadNeed = (text) => new Function('_Ct', 'Va', 'dp', 'CP', 'vd', 'l4t', 'xpe', 'gMa', 'Ufo', 'bt', 'Mme', 'fIA', 'kc', 'gIA',
  'SHr', 'MP', 'xCt', 'Mf', 'KAA', 'wL', 'vHr',
  leadSrc(text) + ';' + needSrc(text) + ';' + fnSrc(text, 'yMa') +
  ';return {W:__geobalWellDecline,G:yMa,L:typeof __geobalFieldLead=="function"?__geobalFieldLead:null};')(
  qmt, Xr, ym, tE, Dd, () => 0, () => 0, 0.12 / 0.88, 0.25, Jt, h0e, Sna, Kc, (i) => (i >= 2 ? 0.88 : 1),
  SHr, MP, xCt, Mf, ['oil', 'gas', 'coal'], wL, P3.Blo);
const PN = loadNeed(patched), ON = loadNeed(original);
const field = (o) => ({ id: o.id, owner: 'A', resource: 'oil', flow: 10, capacityFlow: 10, reserveInitial: 1000, reserveLeft: 900, seeded: true, ...o });
const world = (fs, war = false) => ({ fields: new Map(fs.map((f) => [f.id, f])), war: { A: war } });
const ctry = (fs, util, extra = {}) => ({ key: 'A', _fields: fs.map((f) => f.id), we: { cap: [100, 100, 100, 100], prod: [100 * util, 100 * util, 100 * util, 100 * util] }, ...extra });
const need = (fs, s = 'oil', util = 1, war = false, extra = {}) => PN.W(world(fs, war), ctry(fs, util, extra), s);
const lead = (s, f, war = false, extra = {}) => PN.L(world([], war), ctry([], 1, extra), s, f);
// Lead time, as the game's quote computes a new field's build months (profile build x (0.75 + 0.75 x difficulty) x war
// risk, at least the shortest build, plus the licensing law's months) plus the profile's ramp-up.
const conventionalLead = Math.max(P3.Blo, Math.round(P3.Bx.conventional.build * (0.75 + 0.35 * 0.75))) + P3.Bx.conventional.ramp;
check(conventionalLead === 24 && lead('oil', field({ id: 0 })) === 24, 'lead time: a conventional oil field at the default difficulty, at peace: 15 + 9 = 24 months', String(conventionalLead));
check(lead('oil', field({ id: 0 }), true) === Math.round(15 * 1.0125 * 1.55) + 9, 'lead time: war risk lengthens the build as the game quote does');
check(lead('oil', field({ id: 0 }), false, { lawDelta: 12 }) === 36, 'lead time: licensing-law months added');
check(lead('oil', field({ id: 0, extractType: 'deepwater' })) === Math.round(36 * 1.0125) + 18, 'lead time: deepwater field type');
const gasLead = Math.round(P3.Bx.gas.build * 1.0125) + P3.Bx.gas.ramp;
check(lead('gas', field({ id: 0, resource: 'gas' })) === gasLead, 'lead time: gas profile', String(gasLead));
// Reserve exhaustion: monthly draw = output x the country's use of capacity x reserve units per output / 12.
check(need([field({ id: 1 })]) === 0, 'seeded field with reserves for decades: no need (the game: flat output)');
check(need([field({ id: 2, reserveLeft: 15 })]) === 20, 'seeded field running out in 18 months (lead 24): its whole output counted', String(need([field({ id: 2, reserveLeft: 15 })])));
check(need([field({ id: 2, reserveLeft: 15 })], 'oil', 0.5) === 0, 'the draw follows the country actual output (half used: 36 months left, no need)');
check(need([field({ id: 2, reserveLeft: 25 })]) === 0 && need([field({ id: 2, reserveLeft: 25 })], 'oil', 1, true) === 20, '30 months left: none at peace (lead 24), all at war (lead 33)');
check(need([field({ id: 2, reserveLeft: 25 })], 'oil', 1, false, { lawDelta: 12 }) === 20, '30 months left under a slower licensing law (lead 36): counted');
const dec = field({ id: 3, seeded: false, phase: 'decline', ageMonths: 200, rampMonths: 9, plateauMonths: 48, declineRate: 0.06, reserveLeft: 900 });
const decNeed = 10 * (1 - (1 - 0.06 / 12) ** 24) * 2;
check(near(need([dec]), decNeed), 'new field in decline: the lead time (24 months) at its decline rate', need([dec]).toFixed(4));
const soon = field({ id: 4, seeded: false, phase: 'plateau', ageMonths: 51, rampMonths: 9, plateauMonths: 48, declineRate: 0.06 });
check(near(need([soon]), 10 * (1 - (1 - 0.06 / 12) ** 18) * 2), 'plateau ending in 6 months: 18 months of decline counted', need([soon]).toFixed(4));
check(need([field({ id: 5, seeded: false, phase: 'plateau', ageMonths: 10, rampMonths: 9, plateauMonths: 48, declineRate: 0.06 })]) === 0, 'plateau with more than the lead time left: none');
check(need([{ ...dec, owner: 'B' }]) === 0 && need([{ ...dec, resource: 'gas' }]) === 0 && need([{ ...dec, online: false }]) === 0, 'other owner, other resource, offline: excluded');
check(near(need([{ ...dec, resource: 'gas' }], 'gas'), 0.93 * 10 * (1 - (1 - 0.06 / 12) ** gasLead) * 2), 'gas: its own lead time, counted in saleable units (7% own use)');
check(need([{ ...dec, resource: 'coal' }], 'coal') === 0 && need([{ ...dec, resource: 'coal', seeded: true, reserveLeft: 1 }], 'coal') === 0, 'coal and mines: no decline or exhaustion term (the game keeps its 13.6%)');
check(need([{ ...dec, reserveLeft: 5 }]) === 20, 'a declining field whose reserves run out within the lead time: its whole output');
// a declining field draws its reserves at its declining output, month by month as the game's field
// update moves it: 19.5 units last the 24-month lead time at 6% a year decline (about 18.8 drawn), though not at constant
// output (20), so only its decline is counted; a seeded field (flat output) with the same reserves runs out.
check(near(need([{ ...dec, reserveLeft: 19.5 }]), decNeed), 'a declining field whose reserves outlast the lead time at its declining output: only its decline', need([{ ...dec, reserveLeft: 19.5 }]).toFixed(4));
check(need([field({ id: 2, reserveLeft: 19.5 })]) === 20, 'a seeded field with the same reserves (flat output) runs out: its whole output');
// Ramping project fields: the output still to come counts against the need, for every resource.
const ramp = (o) => field({ id: 6, seeded: false, phase: 'ramp', ageMonths: 2, rampMonths: 9, plateauMonths: 48, declineRate: 0.06, flow: 4, capacityFlow: 10, reserveLeft: 900, ...o });
check(near(need([ramp({})]), -12), 'ramping field: 6 flow units still to come are netted', need([ramp({})]));
check(near(need([ramp({ resource: 'lithium' })], 'lithium'), -12 / 0.88), 'ramping mine counted too, in capacity units (game mine factor 0.88)');
check(near(need([dec, ramp({})]), decNeed - 12), 'decline and ramp net against each other', need([dec, ramp({})]).toFixed(4));
check(near(need([ramp({ reserveLeft: 10 })]), -12 + 20), 'a ramping field whose reserves run out within the lead time: its full capacity is lost after the ramp is netted', need([ramp({ reserveLeft: 10 })]).toFixed(4));
// GMo: the term is inside the netting against spare and pending; a negative term (ramping) lowers the need.
const we = { prod: [100], unmet: [0], imp: [0], exp: [0] };
const goods = (pending, mine = false) => ({ index: 0, mine, tension: 1, consumerPipeline: new Map(), byOwner: new Map([['A', pending]]) });
const c = { key: 'A', we };
check(PN.G(c, goods(0), 5) === 5 && ON.G(c, goods(0), 5) === 0, 'GMo: the sustaining term adds to the need (original ignores it)');
check(PN.G(c, goods(3), 5) === 2 && PN.G(c, goods(8), 5) === 0, 'GMo: pending projects are netted against it');
const short = { ...c, we: { ...we, unmet: [10] } };
check(PN.G(short, goods(0), -6) === 4 && ON.G(short, goods(0), -6) === 10, 'GMo: output still ramping reduces a shortage-driven need (10 - 6)');
check(PN.G(c, goods(0)) === ON.G(c, goods(0)) && PN.G(c, goods(0, true)) === ON.G(c, goods(0, true)), 'yMa without the term: same as the game (wells and mines)');

// ---- EN5: payback over the field's own profile.
const CR = new Function(`${fnSrc(patched, '__geobalCapitalRecovery')};return __geobalCapitalRecovery;`)();
const ref = (r, p) => {
  let A = 0; const n = Math.round(12 * p.life), ra = Math.max(1, p.ramp);
  for (let m = 1; m <= n; m++) { const o = m <= ra ? m / ra : m <= ra + p.plateau ? 1 : (1 - p.decline / 12) ** (m - ra - p.plateau); A += o / 12 / (1 + r) ** (m / 12); }
  return 1 / A;
};
const conv = P3.Bx.conventional, cv = CR(0.05, conv);
check(near(cv, ref(0.05, conv)) && Math.abs(cv - 0.083) < 0.001, 'conventional field at 5%: about 8.3% of cost a year', cv.toFixed(4));
check(Math.abs(CR(0.05, P3.Bx.shale) - 0.235) < 0.001, 'shale well (28%/yr decline) at 5%: about 23.5% a year', CR(0.05, P3.Bx.shale).toFixed(4));
check(CR(0.1, P3.Bx.deepwater) > CR(0.02, P3.Bx.deepwater) && CR(0, P3.Bx.deepwater) > 1 / P3.Bx.deepwater.life, 'rises with the rate; at zero interest above 1/life (ramp and decline)');
check(CR(0.05, {}) > 0 && Number.isFinite(CR(0.05, null)), 'missing profile: finite fallback (25 years flat)');
const loadPick = (text) => new Function('CP', 'vd', 'dLt', '_O',
  `${text.includes('__geobalCapitalRecovery') ? fnSrc(text, '__geobalCapitalRecovery') : ''};${fnSrc(text, 'jfo')};return jfo;`);
const quote = (cost, profile) => () => ({ viable: true, annualValue: 10, operatingCost: 5, cost, months: 24, profile });
const pick = (text, cost, profile) => loadPick(text)((e, a, f) => f, Dd, 1, quote(cost, profile))(
  { finance: {} }, { bondRate: 5, provs: [{ __provKey: 'p', __rw: { oil: [1] } }] }, 'oil', 1, 1, null);
check(pick(original, 80, conv) && near(pick(original, 80, conv).score, (5 - 80 * 0.05) / 3), 'original: cost 80 at 5% approved on interest only (margin 5 > 4)');
check(pick(patched, 80, conv) === null, `patched: cost 80 does not pay back (charge ${(80 * cv).toFixed(2)} > margin 5): rejected`);
check(near(pick(patched, 50, conv).score, (5 - 50 * cv) / 3), 'patched: cost 50 approved with the payback charge', (50 * cv).toFixed(2));
check(pick(original, 30, P3.Bx.shale) && pick(patched, 30, P3.Bx.shale) === null,
  `shale: margin 5 on cost 30 passes on interest, fails on payback (${(30 * CR(0.05, P3.Bx.shale)).toFixed(2)})`);

console.log(failures ? `${failures} of ${checks} checks failed` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
