// P3 function test: slices the snap legislative election out of the patched and the original bundle (since game 1.1.7
// the eligibility check eKt, shared with the Assembly panel, and the call spa; names of build 27016717) and runs it
// with the game's own calendar (na, w0, vg), term length (RC), dissolve-power lookup (Dd), reform-freeze and cooldown
// checks (zZe, Kao), the AI's guard constants (wPo, CPo, MPo) and the AI's mandate reader (DPo), plus stubs for the
// election itself. Checks the player's
// mandate, term-end and caretaker guards at their day boundaries, that other causes and the original's own refusals are
// unchanged, and that T1C clamps pre-game elections to day 0 (why the patch reads the contest's real dates). The
// caretaker rule counts time in caretaker status from the monthly watch; the watch the patch keeps for the player's
// country is checked against the AI's own (BLa) over the same sequence of states.
// Also (2026-12-03): the caretaker watch is kept when the player's party holds the head of state but not the cabinet.
// Other minified names in comments are those of build 26318758; the code and strings use build 27016717's names. Usage: node mods/geoplanetical-balance/tests/p3.test.mjs
// Ported to build 27016717 (game 1.2.0); names and offsets in older comments are history.
import { readFileSync } from 'node:fs';
import { workspaceBuild as pinnedBuild, buildAll, bundlePath, MODS_DIR } from 'geoplanetical-modloader/patcher/build.mjs';
import { loadMods } from 'geoplanetical-modloader/patcher/mods.mjs';

const build = pinnedBuild();
const patched = buildAll(build, loadMods(MODS_DIR, { only: ['geoplanetical-balance'] })).get('simulation-worker.bundle.js').text;
const original = readFileSync(bundlePath(build, 'simulation-worker.bundle.js'), 'utf8');
const slice = (text, from, to) => {
  const a = text.indexOf(from), b = text.indexOf(to, a + 1);
  if (a < 0 || b < 0 || b - a > 20000) throw new Error(`cannot slice ${from} .. ${to}`);
  return text.slice(a, b);
};
for (const t of ['var Ac=Date.UTC(2026,0,1),', 'var ay=864e5,', 'EX=e=>Math.max(0,Math.trunc(Number(e)||0));function w0(']) {
  if (!original.includes(t)) throw new Error(`calendar constant changed: ${t}`);
}
// The game's calendar and constants, from the bundle (identical in both texts).
const game = text => 'const Ac=Date.UTC(2026,0,1),ay=864e5,EX=e=>Math.max(0,Math.trunc(Number(e)||0));' +
  `${slice(text, 'function w0(', 'function na(')}${slice(text, 'function na(', 'function ')}` +
  `${slice(text, 'function RC(', 'function ')}${slice(text, 'function Dd(', 'function ')}` +
  `${slice(text, 'var wPo=', 'function RPo(')}${text.includes('function __geobalMonthsRaw(') ? slice(text, 'function __geobalMonthsRaw(', 'function DPo(') : ''}${slice(text, 'function DPo(', 'function xPo(')}`;
const stubsDecl = 'const {gt,Qn,se,V,Lle,zl,tD,fG,gw}=stubs;';
// From the reform-freeze check (zZe) to the presidential call (lpa): zZe, W6e, Kao, NP1's helper, eKt, P3's helper,
// H6e, ipa, spa. The call is H6e (spa's ok), the panel's check is eKt.
const load = text => new Function('stubs', `${stubsDecl}${game(text)}${slice(text, 'function zZe(', 'function lpa(')}` +
  'return {snap:(e,t,o)=>H6e(e,t,o),check:eKt,Fg:na,T1C:DPo,o5:RC};')(stubs);

const events = [];
const stubs = {
  gt: B => B?.pol?.institutionState || null,
  Qn: B => B?.pol?.institutionState?.government || null,
  se: (A, B) => A.playerKey === B?.key,
  V: (A, type, payload) => events.push({ type, payload }),
  Lle: (s = 'info') => ({ category: 'politique', severity: s }),
  zl: () => null,
  tD: () => {},
  fG: () => null,
  gw: (A, B, Q) => Math.max(B, Math.min(Q, A)),
};
const P = load(patched), O = load(original);
const { Fg, T1C } = P;

let failures = 0, checks = 0;
const check = (ok, what, detail = '') => { checks++; if (!ok) { failures++; console.log(`FAIL ${what}${detail ? `: ${detail}` : ''}`); } };

// A player country with a 5-year chamber "lower" and the dissolve power; the chamber's contest has nextDay.
const world = ({ day = 0, nextDay, status = 'formed', termYears = 5, chamber = {}, contest = true, player = true, watch } = {}) => {
  const ch = { id: 'lower', termYears, composition: { A: 200, B: 150 }, seats: 350, ...chamber };
  const contests = contest ? { 'election:chamber:lower': { type: 'chamber', targetOrganId: 'chamber:lower', nextDay } } : {};
  const B = { key: '826', approval: 50, pol: { chambers: [ch], constitution: { powers: [{ power: 'dissolve', holder: 'head_of_state', target: 'chamber:lower', cooldownDays: 365 }] },
    institutionState: { contests, government: { id: 'g1', status } } } };
  if (watch !== undefined) B.geobalCaretakerWatch = watch;
  const A = {
    day, playerKey: player ? '826' : 'XXX', player: B,
    _pendingReformCandidate: () => null,
    _preflightLegislativeElection: () => ({ ok: true, composition: { A: 180, B: 170 } }),
    _applyPendingReform: () => true,
    _electChamber: () => {},
    _electoralMap: () => ({}),
    // The game schedules the next election one term after the snap vote (nextElectionDay t).
    _onLegislative: (Bc, r, e, t) => {
      const c = Bc.pol.institutionState.contests['election:chamber:lower'];
      if (c) c.nextDay = t;
      return { ok: true };
    },
  };
  return { A, B };
};
const run = (impl, w, cause) => { events.length = 0; return impl.snap(w.A, w.B, cause ? { cause } : undefined); };
const last = () => events[events.length - 1];
// nextDay for a chamber elected `ageDays` before `day`: one 60-month term after that election, the way the game
// schedules it (Fg). Elections before day 0 cannot be built with Fg (it floors at day 0), so they are given directly.
const nextFor = (day, ageDays) => Fg(day - ageDays, 60);

// 1. T1C (the AI's reader) clamps pre-game elections to day 0: an election 18 months before the start reads as day 0.
{
  const next = Fg(0, 42); // last election July 2024, next one July 2029
  const B = world({ nextDay: next }).B;
  check(O.T1C(B, B.pol.chambers[0]) === 0, 'the game reads a pre-game election as day 0 (clamp)', `${O.T1C(B, B.pol.chambers[0])}`);
  check(T1C(B, B.pol.chambers[0]) < -500, 'with P16 the AI reads its real date too', `${T1C(B, B.pol.chambers[0])}`);
  check(Fg(0, 60) - next > 500, 'the patch reads its real age (over 500 days at day 0)', `${Fg(0, 60) - next}`);
}

// 2. Day 0, mandate 18 months old, next election 3.5 years away: allowed (the AI's clamped reading would refuse).
{
  const w = world({ nextDay: Fg(0, 42) });
  check(run(P, w) === true && w.B.approval === 47 && last().type === 'politics.snap_legislative_called', 'old mandate: snap election called, -3 approval');
  // Right after: the chamber was elected today, so a second call is refused, approval unchanged. Since game 1.1.5 the
  // game's own dissolution cooldown (365 days for every parliamentary constitution) answers first.
  check(run(P, w) === false && w.B.approval === 47, 'second call the same day refused, approval unchanged');
  check(last()?.type === 'politics.snap_election_rejected' && last().payload.reason === 'dissolution_cooldown' && last().payload.targetOrganId === 'chamber:lower', 'refusal notice from the game cooldown (1.1.5)', JSON.stringify(last()));
  const o = world({ nextDay: Fg(0, 42) });
  check(run(O, o) === true && run(O, o) === false && o.B.approval === 47, 'original: since 1.1.5 the game cooldown refuses a second call the same day (the exploit is fixed upstream)');
}

// 3. Mandate boundary: refused at 364 days since the last election, allowed at 365 (next election far away).
for (const day of [400, 1000]) {
  const w364 = world({ day, nextDay: nextFor(day, 364) });
  check(run(P, w364) === false && last().payload.reason === 'recent_mandate', `day ${day}: 364 days after the election refused`);
  const w365 = world({ day, nextDay: nextFor(day, 365) });
  check(run(P, w365) === true, `day ${day}: 365 days after the election allowed`);
  check(run(O, world({ day, nextDay: nextFor(day, 364) })) === true, `day ${day}: original allows at 364`);
}

// 3b. a pre-game mandate is dated by P16's rule (next election minus the term, unfloored), so the
// guard and the AI's reader agree across a leap year: at day 0 a 3-year chamber next due one day after the 2-year mark
// (a leap year in between) was elected 364 days before, and is refused (counting a term forward from today gave 365).
{
  const nextDay = Fg(0, 24) + 1, w = world({ nextDay, termYears: 3 }), B = w.B;
  check(T1C(B, B.pol.chambers[0]) === -364, "P16's reader dates the last election 364 days before day 0", String(T1C(B, B.pol.chambers[0])));
  check(Fg(0, 36) - nextDay === 365, 'setup: counting one term forward from today gives 365 days (a leap year in between)', String(Fg(0, 36) - nextDay));
  check(run(P, w) === false && last().payload.reason === 'recent_mandate', 'the guard refuses on the same date (364 days, recent_mandate)', JSON.stringify(last()));
  const w2 = world({ nextDay: nextDay - 1, termYears: 3 });
  check(T1C(w2.B, w2.B.pol.chambers[0]) === -365 && run(P, w2) === true, 'one day older (365 days by P16): allowed');
}

// 4. Term end: refused 179 days before the scheduled election, allowed at 180 (mandate old).
for (const day of [0, 700]) {
  check(run(P, world({ day, nextDay: day + 179 })) === false && last().payload.reason === 'term_ending', `day ${day}: 179 days before the election refused (term_ending)`);
  check(run(P, world({ day, nextDay: day + 180 })) === true, `day ${day}: 180 days before allowed`);
  check(run(P, world({ day, nextDay: day })) === false && last().payload.reason === 'term_ending', `day ${day}: election due today refused`);
}

// 5. Caretaker government: judged on time in caretaker status (the watch), 60 days, whatever the mandate or term (the
// AI's deadlock rule in j1C). The election's age does not matter.
{
  const day = 500;
  const watch = since => ({ governmentId: 'g1', sinceDay: since });
  // A review case: the government fell 100 days after its election; it became caretaker today (the watch just saw it).
  check(run(P, world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: watch(day) })) === false && last().payload.reason === 'formation_pending', 'fresh collapse 100 days after the election refused (formation_pending, 0 caretaker days)');
  check(run(P, world({ day, status: 'caretaker', nextDay: nextFor(day, 100) })) === false && last().payload.reason === 'formation_pending', 'caretaker not yet seen by a monthly review: 0 days, refused');
  check(run(P, world({ day, status: 'caretaker', nextDay: nextFor(day, 900), watch: watch(day - 59) })) === false && last().payload.reason === 'formation_pending', 'old mandate, 59 caretaker days: refused');
  check(run(P, world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: watch(day - 60) })) === true, '60 caretaker days: allowed despite a 100-day-old mandate');
  check(run(P, world({ day, status: 'caretaker', nextDay: day + 10, watch: watch(day - 70) })) === true, '70 caretaker days near the term end: allowed');
  check(run(P, world({ day, status: 'caretaker', nextDay: nextFor(day, 900), watch: { governmentId: 'g0', sinceDay: day - 300 } })) === false && last().payload.reason === 'formation_pending', 'watch of an earlier government ignored (0 days)');
  check(run(P, world({ day, status: 'caretaker', contest: false, watch: watch(day - 10) })) === false && last().payload.reason === 'formation_pending', 'caretaker check applies without a chamber contest (as _Po)');
  check(run(P, world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: { governmentId: 'g1', sinceDay: 'x' } })) === false, 'malformed watch day counts as today (rm), refused');
  // A formed government ignores any stale watch: the mandate rule decides.
  check(run(P, world({ day, nextDay: nextFor(day, 900), watch: watch(day - 300) })) === true, 'formed government, old mandate: allowed');
  check(run(P, world({ day, nextDay: nextFor(day, 100), watch: watch(day - 300) })) === false && last().payload.reason === 'recent_mandate', 'formed government, stale watch, 100-day mandate: recent_mandate');
  check(run(O, world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: watch(day) })) === true, 'original: fresh caretaker dissolves at once');
  // A successful player dissolution clears the watch (as YJQ after an AI dissolution): a hung result that leaves the same
  // government caretaker cannot be dissolved again on the old clock. A refused call keeps it; AI causes never touch it.
  {
    const w = world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: watch(day - 60) });
    check(P.snap(w.A, w.B) === true && !('geobalCaretakerWatch' in w.B), 'allowed dissolution clears the watch');
    w.A.day = day + 1;
    delete w.B.pol._lastDissolutionDay; // the game's 1.1.5 cooldown would answer first; test the watch alone
    check(P.snap(w.A, w.B) === false && last().payload.reason === 'formation_pending', 'still caretaker the next day: refused (0 days until the next review)');
    const r = world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: watch(day - 10) });
    P.snap(r.A, r.B);
    check(r.B.geobalCaretakerWatch?.sinceDay === day - 10, 'refused dissolution keeps the watch');
    for (const cause of ['deadlock', 'no_confidence']) {
      const ai = world({ day, status: 'caretaker', nextDay: nextFor(day, 100), watch: watch(day - 10) });
      check(P.snap(ai.A, ai.B, { cause }) === true && ai.B.geobalCaretakerWatch?.sinceDay === day - 10, `cause ${cause}: dissolves as in the original, watch untouched`);
    }
  }
}

// 5b. The monthly watch for the player's country matches the AI's (YJQ) record over the same states, and the agenda
// loop still skips the player's country while running AI countries.
{
  const loopText = slice(patched, 'for(let f of t)!u.has(f.key)||(', '(E||={fiscal:');
  const watchExpr = loopText.slice('for(let f of t)!u.has(f.key)||'.length, loopText.lastIndexOf('||e.playerControlsGovernment(f)||'));
  const tick = new Function('Qn', 'yU', 'se', `return (e,f)=>${watchExpr};`)(stubs.Qn, v => (Number.isFinite(Number(v)) ? Number(v) : 0),
    (e, c) => e.playerKey != null && String(c?.key ?? c) === String(e.playerKey));
  const yjq = new Function('Qn', 'yU', '_Po', 'se', 'H6e', `${slice(original, 'function BLa(', 'var pLa=')}return BLa;`)(
    stubs.Qn, (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d), () => ({ dissolve: false }), () => false, () => false);
  const country = () => ({ key: 'P', brain: {}, pol: { institutionState: { government: { id: 'g1', status: 'installed' } } } });
  const mine = country(), ai = country();
  const steps = [[7, 'installed', 'g1'], [14, 'caretaker', 'g1'], [21, 'caretaker', 'g1'], [28, 'caretaker', 'g2'], [35, 'installed', 'g2'], [42, 'caretaker', 'g2'], [49, 'caretaker', 'g2']];
  let same = true;
  for (const [day, status, gid] of steps) {
    for (const c of [mine, ai]) c.pol.institutionState.government = { id: gid, status };
    tick({ day, playerControlsGovernment: () => true }, mine);
    yjq({ day, playerKey: 'X' }, ai);
    const a = JSON.stringify(mine.geobalCaretakerWatch ?? null), b = JSON.stringify(ai.brain.memory.caretakerWatch ?? null);
    if (a !== b) { same = false; console.log(`  day ${day}: player ${a} vs AI ${b}`); }
  }
  check(same, 'player watch equals the AI watch at every monthly review (start, keep, new government, clear)');
  check(JSON.stringify(mine.geobalCaretakerWatch) === JSON.stringify({ governmentId: 'g2', sinceDay: 42 }), 'watch after the sequence', JSON.stringify(mine.geobalCaretakerWatch));
  const aiCountry = country();
  aiCountry.pol.institutionState.government.status = 'caretaker';
  check(!tick({ day: 3, playerControlsGovernment: () => false }, aiCountry) && !('geobalCaretakerWatch' in aiCountry), 'AI country: no player watch, falls through to its agenda');
  check(patched.includes('(Qn(f)),0)||e.playerControlsGovernment(f)||(E||={fiscal:'), 'loop still skips the player country after the watch');
  // The player's party holds a dissolving head of state but not the cabinet (the computer runs the government): the
  // watch is kept, so a snap election opens after 60 days of caretaker, and the computer's review of the country runs.
  const pres = country();
  pres.pol.institutionState.government.status = 'caretaker';
  const v = tick({ day: 5, playerKey: 'P', playerControlsGovernment: () => false }, pres);
  check(!v && JSON.stringify(pres.geobalCaretakerWatch) === JSON.stringify({ governmentId: 'g1', sinceDay: 5 }), 'player head of state without the cabinet: watch kept, the computer review still runs', JSON.stringify({ v, w: pres.geobalCaretakerWatch }));
  const gov = country(); gov.pol.institutionState.government.status = 'caretaker';
  check(!tick({ day: 5, playerKey: 'P', playerControlsGovernment: () => true }, gov) && gov.geobalCaretakerWatch?.sinceDay === 5, 'player governing: watch kept (the loop then skips it on playerControlsGovernment)');
}

// 6. Other causes are untouched: no-confidence, deadlock and opportunity dissolve as before with a fresh mandate.
for (const cause of ['no_confidence', 'deadlock', 'opportunity']) {
  const w = world({ day: 400, nextDay: nextFor(400, 10) });
  check(run(P, w, cause) === true && last().payload.cause === cause, `cause ${cause}: not guarded`);
}

// 7. No contest or no scheduled day: as the original (no guard).
check(run(P, world({ contest: false })) === true, 'no chamber contest: allowed as before');
for (const bad of [undefined, null, NaN, 'x']) check(run(P, world({ nextDay: bad })) === true, `contest nextDay ${String(bad)}: allowed as before`);

// 8. The original's own refusals are unchanged: no dissolve power, reform freeze (before the new guards).
{
  const w = world({ nextDay: Fg(0, 42) }), wo = world({ nextDay: Fg(0, 42) });
  w.B.pol.constitution.powers = []; wo.B.pol.constitution.powers = [];
  check(run(P, w) === false && last().payload.reason === 'chamber_required' && events.length === 1, "no dissolve power: the game's own refusal (chamber_required)");
  const ep = JSON.stringify(events);
  check(run(O, wo) === false && JSON.stringify(events) === ep, 'no dissolve power: same refusal as the original');
  const f = world({ day: 400, nextDay: nextFor(400, 10) });
  f.B.pol._lastElectoralReformDay = 390; // the game's six-month freeze after an electoral reform
  check(run(P, f) === false && last().payload.reason === 'reform_freeze' && events.length === 1, 'reform freeze: the original refusal comes first');
}
// The Assembly panel's check (eKt with the default cause) shows the guards, and only for the player's cause.
{
  const w = world({ day: 400, nextDay: nextFor(400, 100) });
  const c = P.check(w.A, w.B);
  check(c.ok === false && c.reason === 'recent_mandate' && c.chamberId === 'lower' && c.approvalCost === 3, 'panel check shows recent_mandate', JSON.stringify(c));
  check(O.check(w.A, w.B).ok === true, 'original panel check allows it');
  check(P.check(w.A, w.B, 'opportunity').ok === true && P.check(w.A, w.B, 'no_confidence').ok === true, 'panel check for other causes: no guard');
  const free = () => world({ day: 400, nextDay: nextFor(400, 900) }).B;
  check(JSON.stringify(P.check(w.A, free())) === JSON.stringify(O.check(w.A, free())), 'no guard applies: same check result as the original');
}
// A refusal for a country that is not the player's sends no notice (as the game's other refusals in spa).
check(run(P, world({ player: false, day: 400, nextDay: nextFor(400, 10) })) === false && events.length === 0, 'non-player country: refused without a notice');

// 9. Partial renewal: the term is the renewal cycle (o5), so the last renewal is one cycle before the next.
{
  const chamber = { renew: 'partial', renewCycle: 3, termYears: 6 };
  const day = 900;
  check(P.o5({ ...chamber }) === 36, 'partial renewal cycle is 36 months');
  check(run(P, world({ day, chamber, nextDay: Fg(day - 300, 36) })) === false && last().payload.reason === 'recent_mandate', 'partial renewal 300 days ago refused');
  check(run(P, world({ day, chamber, nextDay: Fg(day - 400, 36) })) === true, 'partial renewal 400 days ago allowed');
}

// 10. Same inputs, same result, original and patched agree when no guard applies.
{
  const a = world({ nextDay: Fg(0, 42) }), b = world({ nextDay: Fg(0, 42) });
  run(P, a); const ea = JSON.stringify(events);
  run(O, b); const eb = JSON.stringify(events);
  check(JSON.stringify(a.B) === JSON.stringify(b.B) && ea === eb, 'allowed call: same state and events as the original');
}

console.log(`${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
