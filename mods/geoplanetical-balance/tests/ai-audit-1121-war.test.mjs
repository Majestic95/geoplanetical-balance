// Function tests for the AI audit war set of 2026-11-21 (ported to build 27016717): AX14 (war and crisis utilities weigh the
// attacker's finances and expected sanctions), AX16 (treaty allies weigh the aggressor's nuclear cover, strength and trade ties), AX23 (crisis opponents
// are weighed by their rung), AX25 (second war). AX15 is held (proposals/held/tests/ax15.test.mjs). Each function runs from the original
// and the patched bundle on the same inputs with its helpers stubbed; every effect has a negative control.
// Usage: node mods/geoplanetical-balance/tests/ai-audit-1121-war.test.mjs (from the repo root)
// Ported to build 27016717 (game 1.2.0); names and offsets in older comments are history.
import { readFileSync } from 'node:fs';
import { workspaceBuild as pinnedBuild, buildAll, bundlePath, MODS_DIR } from 'geoplanetical-modloader/patcher/build.mjs';
import { loadMods } from 'geoplanetical-modloader/patcher/mods.mjs';

const build = pinnedBuild();
const O = readFileSync(bundlePath(build, 'simulation-worker.bundle.js'), 'utf8');
const P = buildAll(build, loadMods(MODS_DIR, { only: ['geoplanetical-balance'] })).get('simulation-worker.bundle.js').text;
let failures = 0, checks = 0;
const check = (ok, what, detail = '') => { checks++; if (!ok) { failures++; console.log(`FAIL ${what}${detail !== '' ? `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); } };
const fnSrc = (text, name, need = true) => {
  const s = text.indexOf(`function ${name}(`);
  if (s < 0) { if (need) throw new Error(`${name}: not found`); return ''; }
  if (text.indexOf(`function ${name}(`, s + 1) >= 0) throw new Error(`${name}: found twice`);
  let depth = 0, i = text.indexOf('{', text.indexOf(')', s));
  for (; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) break; }
  return text.slice(s, i + 1);
};
const load = (text, names, stubs, helpers = []) => {
  const src = names.map(n => fnSrc(text, n)).join('\n') + helpers.map(n => fnSrc(text, n, false)).join('\n');
  const keys = Object.keys(stubs);
  return new Function(...keys, `${src};return {${names.join(',')}};`)(...keys.map(k => stubs[k]));
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ---------- AX14 ----------
{
  const zn = { pressure: 0 };
  const st = { Un: () => ({ ...zn }), ng: clamp, Eb: (x, d = 0) => (Number.isFinite(x) ? x : d), kp: () => null, MHA: new Set() };
  const Lo = load(O, ['o0o'], st), Lp = load(P, ['o0o'], st, ['__geobalWarEcon']);
  const inputs = (actor) => ({ actor, leader: { ambition: 0.5, hawkish: 0.5, nationalist: 0.5, authoritarian: 0.5, integrity: 0.5, institutionalist: 0.5 },
    targetKey: '1', hostility: 0.8, powerRatio: 1.5, tradeExposure: 0.1, domesticFragility: 0, nuclearRisk: 0, crisisPressure01: 0.5, targetFragility: 0, openQuote: null });
  const obj = (leg) => ({ id: 'status:x', allowsWar: true, legitimacy01: leg, warGoalType: 'status', preference: 0 });
  const actor = (extra = {}) => ({ brain: { priorities: { security: 0.4 } }, gdpVol: 1000, exports: 200, imports: 200, ...extra });
  const u = (L, a, leg) => L.o0o(inputs(a), obj(leg)).utilities;
  zn.pressure = 0;
  const solventClosed = actor({ exports: 0, imports: 0 });
  check(near(u(Lp, solventClosed, 0.3).war, u(Lo, solventClosed, 0.3).war) && near(u(Lp, solventClosed, 0.3).coercion, u(Lo, solventClosed, 0.3).coercion),
    'AX14: solvent closed economy: utilities unchanged');
  const open = actor();
  check(near(u(Lp, open, 1).war, u(Lo, open, 1).war), 'AX14: a fully legitimate war carries no sanction term');
  check(near(u(Lo, open, 0.3).war - u(Lp, open, 0.3).war, 0.4 * 0.2 * 0.7), 'AX14: open economy, weak legitimacy: war cost +0.4 x openness x (1 - legitimacy)',
    u(Lo, open, 0.3).war - u(Lp, open, 0.3).war);
  zn.pressure = 0.5;
  const stressed = actor({ exports: 0, imports: 0 });
  check(near(u(Lo, stressed, 0.3).war - u(Lp, stressed, 0.3).war, 0.15), 'AX14: fiscal pressure 0.5 adds 0.15 to the war cost');
  check(near(u(Lo, stressed, 0.3).coercion - u(Lp, stressed, 0.3).coercion, 0.35 * 0.15), 'AX14: and 0.35 of it to crisis coercion');
  { const w5 = u(Lo, stressed, 0.3).war; zn.pressure = 0; const w0 = u(Lo, stressed, 0.3).war; zn.pressure = 0.5;
    check(w5 === w0, 'AX14 negative control: the original war utility is the same at fiscal pressure 0 and 0.5', [w0, w5]); }
  zn.pressure = 1;
  const broke = actor({ defaulted: true, _trade: { openness: 100 } });
  check(near(u(Lo, broke, 0).war - u(Lp, broke, 0).war, 0.3 + 0.4 + 0.4), 'AX14: defaulted, full pressure, fully open, illegitimate: +1.1 cost (bound)');
  for (const bad of [{ gdpVol: 0, gdp: 0 }, { gdpVol: NaN, exports: NaN }, { _trade: { openness: 'x' } }, { _trade: { openness: -50 } }]) {
    zn.pressure = NaN;
    const d = u(Lo, actor(bad), 0.3).war - u(Lp, actor(bad), 0.3).war;
    check(Number.isFinite(d) && d >= 0 && d <= 1.1 + 1e-9, `AX14: bad inputs ${JSON.stringify(bad)}: finite bounded cost`, d);
  }
  const notWar = { ...obj(0.3), allowsWar: false };
  zn.pressure = 0.5;
  check(Lp.o0o(inputs(stressed), notWar).utilities.war === -2, 'AX14: an objective that disallows war stays at -2');
}

// ---------- AX25 ----------
{
  const zn = { pressure: 0 };
  const st = { Un: () => ({ ...zn }), ng: clamp, Eb: (x, d = 0) => (Number.isFinite(x) ? x : d), kp: () => null, MHA: new Set() };
  const Lo = load(O, ['o0o'], st), Lp = load(P, ['o0o'], st, ['__geobalWarEcon']);
  const inp = (actor) => ({ actor, leader: { ambition: 0.5, hawkish: 0.5, nationalist: 0.5, authoritarian: 0.5, integrity: 0.5, institutionalist: 0.5 },
    targetKey: '1', hostility: 0.8, powerRatio: 1.5, tradeExposure: 0, domesticFragility: 0, nuclearRisk: 0, crisisPressure01: 0.5, targetFragility: 0, openQuote: null });
  const obj = { id: 'status:x', allowsWar: true, legitimacy01: 1, warGoalType: 'status', preference: 0 };
  const peace = { brain: { priorities: {} }, exports: 0, imports: 0, gdpVol: 100 }, war = { ...peace, atWar: true };
  check(near(Lp.o0o(inp(peace), obj).utilities.war, Lo.o0o(inp(peace), obj).utilities.war), 'AX25: at peace: war utility unchanged');
  check(near(Lo.o0o(inp(war), obj).utilities.war - Lp.o0o(inp(war), obj).utilities.war, 0.35), 'AX25: already at war: war utility 0.35 lower');
  check(Lo.o0o(inp(war), obj).utilities.war === Lo.o0o(inp(peace), obj).utilities.war, 'AX25 negative control: the original ignores an existing war');
  check(near(Lp.o0o(inp(war), obj).utilities.coercion, Lo.o0o(inp(war), obj).utilities.coercion), 'AX25: coercion unchanged');
  check(Lp.o0o(inp(war), { ...obj, allowsWar: false }).utilities.war === -2, 'AX25: an objective without war stays at -2');
}

// ---------- AX23 ----------
// Game 1.2.0: who is on the threat list is the game's (neighbours, rivals, wars, and holders of aggression, territorial,
// security, humiliation or nuclear-use grudges, which coercive crisis measures now create); AX23 keeps the rung floor
// for listed crisis opponents and the defence review on a rung change.
{
  const rel = new Map(), rung = new Map();
  const st = {
    jNr: () => null, XjA: (c) => c.value ?? 10, VNr: () => 0, en: (k, d) => d, $jA: () => !1, c6: clamp, yl: (x, d = 0) => (Number.isFinite(x) ? x : d),
    xt: (e, a, b) => rel.get(b.key) ?? 0, zNr: () => ({ land: 1 }),
    Ko: () => ({ authoritarianRaw: 0.5, competence: 0.5, riskTolerance: 0.5, hawkish: 0.5, nationalist: 0.5, paranoia: 0.3 }),
    k: (a, b) => (a < b ? -1 : a > b ? 1 : 0), xs: (c, key) => rung.get(`${c.id}:${key}`) ?? 0,
    ozA: () => ({ reputationByKey: new Map() }), AzA: new Set(['aggression', 'territorial', 'security', 'humiliation', 'nuclear_use']),
    us: { paranoia: 0.3 }, JNr: () => 0,
  };
  check(P.includes('AzA=new Set(["aggression","territorial","security","humiliation","nuclear_use"])'), 'AX23: the game\'s grudge kinds that put a country on the threat list are as stubbed');
  const names = ['__geobalCrisisList', '__geobalCrisisFoeKeys', '__geobalCrisisThreat', '__geobalCrisisSig'];
  check(!P.includes('__geobalCrisisFoes'), 'AX23: the patch no longer adds crisis opponents to the threat list (the game\'s grudges do)');
  const Lo = load(O, ['RHe'], st), Lp = load(P, ['RHe'], st, names);
  // T holds one coercive-measure security grudge (0.12, the game's uNt) against the crisis opener F: on the list, but
  // below the 0.15 cut on its own.
  const T = { key: 'T', forces: {}, brain: { grudges: { F: { kind: 'security', mag: 0.12 } } }, value: 10 }, F = { key: 'F', forces: {}, value: 30 }, N = { key: 'N', forces: {}, value: 30 };
  const G = { key: 'G', forces: {}, value: 30 };
  const crises = new Map([['c1', { id: 'c1', status: 'active', openerKey: 'F', targetKey: 'T' }]]);
  const world = { countries: new Map([['T', T], ['F', F], ['N', N], ['G', G]]), world: { adjacency: { T: ['N'] } }, securityCrises: { crises } };
  rung.set('c1:F', 3);
  const a = Lo.RHe(world, T), b = Lp.RHe(world, T);
  check(!a.primary && b.primary?.key === 'F' && b.primary.hostility === 1, 'AX23: a listed crisis opener at rung 3 becomes the primary threat (hostility 1)', [a.primary, b.primary?.key, b.primary?.hostility]);
  check(a.aggregatePressure === 0 && b.aggregatePressure > 0, 'AX23 negative control: the original weighs that opener only by its 0.12 grudge, below the cut');
  rung.set('c1:F', 1);
  check(Math.abs(Lp.RHe(world, T).primary.hostility - 1 / 3) < 1e-12, 'AX23: rung 1 gives hostility 1/3');
  rung.set('c1:F', 0);
  check(Lp.RHe(world, T).primary === null, 'AX23: rung 0 stays below the 0.15 floor');
  T.brain.grudges = {}; rung.set('c1:F', 3);
  check(JSON.stringify(Lp.RHe(world, T)) === JSON.stringify(Lo.RHe(world, T)), 'AX23: an opener the game does not list (no grudge, not a neighbour or rival) is left to the game');
  T.brain.grudges = { F: { kind: 'security', mag: 0.12 } };
  rel.set('N', -60); rung.set('c1:F', 0);
  check(JSON.stringify(Lp.RHe(world, T)) === JSON.stringify(Lo.RHe(world, T)), 'AX23: without crisis escalation the threat is the game\'s own');
  crises.get('c1').status = 'resolved'; rung.set('c1:F', 3);
  check(JSON.stringify(Lp.RHe(world, T)) === JSON.stringify(Lo.RHe(world, T)), 'AX23: a closed crisis counts for nothing');
  crises.get('c1').status = 'active';
  check(/warSignature:`\$\{t\.atWar\?1:0\}:\$\{a\}\$\{__geobalCrisisSig\(e,t\.key\)\}`/.test(P), 'AX23: the defence-review signature carries the crisis opponents');
  const Ls = load(P, ['__geobalCrisisSig'], st, ['__geobalCrisisList', '__geobalCrisisFoeKeys']);
  rung.set('c1:F', 2);
  check(Ls.__geobalCrisisSig(world, 'T') === ':F=2' && Ls.__geobalCrisisSig(world, 'N') === '', 'AX23: signature lists F at rung 2 for T; empty for N (old saves compare equal)', Ls.__geobalCrisisSig(world, 'T'));
  rung.set('c1:F', 0);
  check(Ls.__geobalCrisisSig(world, 'T') === '', 'AX23: an opponent at rung 0 adds nothing to the signature');
  crises.get('c1').supporters = { N: 'opener', T2: 'target' }; rung.set('c1:N', 3); rung.set('c1:F', 3);
  check(Ls.__geobalCrisisSig(world, 'T') === ':F=3,N=3', 'AX23: a supporter on the other side is an opponent; a second opponent escalating changes the signature', Ls.__geobalCrisisSig(world, 'T'));
  rel.delete('N');
  check(Lp.RHe(world, T).rivalArms.some(x => x.key === 'N') && !Lo.RHe(world, T).rivalArms.some(x => x.key === 'N'), 'AX23: an escalated supporter the game lists (a neighbour) gets the rung floor');
  rung.set('c1:N', 0);
  check(!Lp.RHe(world, T).rivalArms.some(x => x.key === 'N'), 'AX23: a supporter at rung 0 gets no floor');
  delete crises.get('c1').supporters;
}

// ---------- AX16 ----------
{
  const pw = new Map(), nuc = new Map(), trade = new Map();
  const st = {
    Ko: () => ({ hawkish: 0.5, riskTolerance: 0 }), ml: () => !1, $ne: () => null, wm: () => ({ ok: !0 }),
    NI: (e, a, o) => ({ value: nuc.get(o) ?? 0 }), DNt: (e, c) => pw.get(c.key) ?? 0, fl: (a, ks) => trade.get(ks[0]) ?? 0,
  };
  const Lo = load(O, ['RVA'], st), Lp = load(P, ['RVA'], st, ['__geobalTreatyRisk', '__geobalTreatyAdj']);
  const M = { key: 'M', treasury: 10 }, D = { key: 'D' }, A = { key: 'A' };
  const align = { M: { D: 0.8, A: -0.2 } };
  const world = { countries: new Map([['M', M], ['D', D], ['A', A]]), militaryTreaties: new Map([['t', { credibility: 0.8 }]]), _alignment: (x, y) => align[x.key]?.[y.key] ?? 0 };
  const call = { memberKey: 'M', defenderKey: 'D', aggressorKey: 'A', treatyId: 't', warId: 'w' };
  const sc = (L) => L.RVA(world, call);
  pw.set('A', 100); pw.set('M', 60); pw.set('D', 50);
  check(near(sc(Lp).score, sc(Lo).score) && sc(Lp).response === sc(Lo).response, 'AX16: weaker aggressor, no nukes, no trade: same answer', [sc(Lp), sc(Lo)]);
  const base = sc(Lo).score;
  check(sc(Lo).response === 'join', 'AX16: the case is a join call on the original', sc(Lo));
  nuc.set('A', 1);
  check(near(base - sc(Lp).score, 0.45) && sc(Lp).response === 'support', 'AX16: nuclear-armed aggressor: cautious ally supports instead of joining', sc(Lp));
  check(sc(Lo).score === base, 'AX16 negative control: the original ignores the aggressor\'s nukes');
  nuc.set('A', 0); pw.set('A', 330);
  check(near(base - sc(Lp).score, 0.5), 'AX16: aggressor three times member+defender: power term at its cap 0.5', base - sc(Lp).score);
  pw.set('A', 100); trade.set('A', 0.5);
  check(near(base - sc(Lp).score, 0.15), 'AX16: half of trade with the aggressor: -0.15', base - sc(Lp).score);
  st.Ko = () => ({ hawkish: 0.5, riskTolerance: 1 });
  const Lp2 = load(P, ['RVA'], st, ['__geobalTreatyRisk', '__geobalTreatyAdj']), Lo2 = load(O, ['RVA'], st);
  check(near(Lo2.RVA(world, call).score - Lp2.RVA(world, call).score, 0.15 / 3), 'AX16: a reckless leader weighs it a third as much');
  {
    // A weak call (access on the original) is never pushed to a refusal.
    align.M = { D: 0.15, A: 0 }; M.treasury = -1; nuc.set('A', 1); trade.set('A', 0); pw.set('A', 100);
    const o = Lo2.RVA(world, call), p = Lp2.RVA(world, call);
    st.Ko = () => ({ hawkish: 0.5, riskTolerance: 0 });
    const Lp3 = load(P, ['RVA'], st, ['__geobalTreatyRisk', '__geobalTreatyAdj']), Lo3 = load(O, ['RVA'], st);
    const o3 = Lo3.RVA(world, call), p3 = Lp3.RVA(world, call);
    check(o3.response === 'access' && p3.response === 'access' && p3.score > 0.12 && p3.score < o3.score, 'AX16: access stays access under the penalty (floor at the access line)', [o3, p3]);
    align.M = { D: 0.0, A: 0.3 };
    const o4 = Lo3.RVA(world, call), p4 = Lp3.RVA(world, call);
    check(o4.response === 'refuse' && p4.score === o4.score, 'AX16: a refusal is unchanged', [o4.score, p4.score]);
    align.M = { D: 0.8, A: -0.2 }; M.treasury = 10; void o; void p;
  }
  trade.set('A', NaN); pw.set('A', NaN); nuc.set('A', 'x');
  check(Number.isFinite(Lp2.RVA(world, call).score), 'AX16: bad inputs give a finite score');
  // The risk is the aggressor's against the member, with the member's and the defender's land forces together.
  nuc.clear(); trade.clear(); pw.clear(); pw.set('M', 10); pw.set('D', 40); pw.set('A', 100);
  check(near(sc(Lo).score - sc(Lp).score, 0.25 * 1), 'AX16: power term uses member + defender (100 / 50 - 1 = 1), not the aggressor twice', sc(Lo).score - sc(Lp).score);
}

console.log(`${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
