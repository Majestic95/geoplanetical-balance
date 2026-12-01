// NP1 function test: runs the real snap legislative election (H6e/spa with the game's dissolution check eKt, which holds
// the 1.1.3 cooldown, and P3's guards; names of build 27016717) from
// the patched and the original bundle, on the P3 test's harness (the game's own calendar and constants, stubs for the
// election itself). Checks that the player's snap election is exempt from the 1.1.3 dissolution cooldown once the same
// caretaker government has lasted 60 days on P3's watch (the AI's deadlock rule), and not before; that the refusal
// notice gives the day the exemption opens; that formed governments, other causes and AI countries keep the cooldown;
// and that the no-confidence notice no longer claims an election the cooldown refuses.
// Usage: node mods/geoplanetical-balance/tests/np1.test.mjs (from the repo root)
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
// H6e, ipa, spa. The call is H6e (spa's ok), the Assembly panel's check is eKt.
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

const D = 400;
const cw = (opts, lastDiss = D - 100) => { const w = world({ day: D, nextDay: nextFor(D, 900), ...opts }); w.B.pol._lastDissolutionDay = lastDiss; return w; };
const watch = since => ({ governmentId: 'g1', sinceDay: since });
// Caretaker for 60 days on P3's watch, inside the cooldown (last dissolution 100 days ago, cooldown to day D+265).
{
  const p = cw({ status: 'caretaker', watch: watch(D - 60) }), o = cw({ status: 'caretaker', watch: watch(D - 60) });
  check(run(O, o) === false && last().payload.reason === 'dissolution_cooldown' && last().payload.untilDay === D + 265, 'original: cooldown refuses the caretaker player until the year ends', JSON.stringify(last()));
  check(run(P, p) === true && last().type === 'politics.snap_legislative_called', 'patched: 60 caretaker days, election called despite the cooldown', JSON.stringify(last()));
}
{
  const p = cw({ status: 'caretaker', watch: watch(D - 59) });
  check(run(P, p) === false && last().payload.reason === 'dissolution_cooldown' && last().payload.untilDay === D + 1, 'patched: 59 caretaker days refused; notice gives tomorrow', JSON.stringify(last()));
  const n = cw({ status: 'caretaker' });
  check(run(P, n) === false && last().payload.untilDay === D + 60, 'patched: caretaker not yet seen by a review, notice gives today + 60', JSON.stringify(last()));
  const g0 = cw({ status: 'caretaker', watch: { governmentId: 'g0', sinceDay: D - 300 } });
  check(run(P, g0) === false && last().payload.untilDay === D + 60, 'patched: watch of an earlier government ignored', JSON.stringify(last()));
  const f = cw({ status: 'formed', watch: watch(D - 300) });
  check(run(P, f) === false && last().payload.reason === 'dissolution_cooldown' && last().payload.untilDay === D + 265, 'patched: formed government keeps the cooldown and its date', JSON.stringify(last()));
  // The Assembly panel reads the same check (eKt, default cause "player").
  const w60 = cw({ status: 'caretaker', watch: watch(D - 60) });
  const c59 = P.check(p.A, p.B), c60 = P.check(w60.A, w60.B);
  check(c59.ok === false && c59.reason === 'dissolution_cooldown' && c59.untilDay === D + 1 && c60.ok === true, 'panel check: refused at 59 caretaker days (until tomorrow), open at 60', `${JSON.stringify(c59)} ${JSON.stringify(c60)}`);
}
// an electoral-reform freeze ending after the caretaker exemption opens (but before the cooldown
// ends): the game's check reports the cooldown (it ends later), so the date given must be the freeze's end, not the
// caretaker opening, or the call is refused again on that day (reason reform_freeze).
{
  const rz = () => { const w = cw({ status: 'caretaker', watch: watch(D - 59) }); w.B.pol._lastElectoralReformDay = D - 150; return w; };
  const F = Fg(D - 150, 6), w = rz();
  check(F > D + 1 && F < D + 265, 'setup: the freeze ends after the caretaker opening (D+1) and before the cooldown (D+265)', String(F - D));
  const c = P.check(w.A, w.B);
  check(c.ok === false && c.reason === 'dissolution_cooldown' && c.untilDay === F, 'panel check: the date given is the end of the reform freeze', JSON.stringify(c));
  const r = rz();
  check(run(P, r) === false && last().payload.untilDay === F, 'call notice: the same date', JSON.stringify(last()));
  const w1 = rz(); w1.A.day = D + 1;
  const c1 = P.check(w1.A, w1.B);
  check(c1.ok === false && c1.reason === 'reform_freeze' && c1.untilDay === F, 'the day the caretaker exemption opens, the game refuses for the freeze until that same date', JSON.stringify(c1));
  const wf = rz(); wf.A.day = F;
  check(P.check(wf.A, wf.B).ok === true, 'on the date given the dissolution is allowed', JSON.stringify(P.check(wf.A, wf.B)));
  const o = rz();
  check(O.check(o.A, o.B).untilDay === D + 265, 'original: the cooldown end', JSON.stringify(O.check(o.A, o.B)));
}
{
  const nc = cw({ status: 'caretaker', watch: watch(D - 60) });
  check(run(P, nc, 'no_confidence') === false, 'patched: cause no_confidence still refused by the cooldown');
  const ai = cw({ status: 'caretaker', watch: watch(D - 60), player: false });
  check(run(P, ai) === false, 'patched: not the player country, cooldown applies');
  const dl = cw({ status: 'caretaker', player: false });
  check(run(P, dl, 'deadlock') === run(O, cw({ status: 'caretaker', player: false }), 'deadlock'), 'patched: AI deadlock dissolution unchanged');
  const over = cw({ status: 'caretaker', watch: watch(D - 60) }, D - 400);
  check(run(P, over) === true && run(O, cw({ status: 'caretaker', watch: watch(D - 60) }, D - 400)) === true, 'cooldown over: allowed in both');
  const fresh = cw({ status: 'caretaker', watch: watch(D - 10) }, D - 400);
  check(run(P, fresh) === false && last().payload.reason === 'formation_pending', "P3's caretaker guard still refuses the first 60 days");
}
// The no-confidence notice: electionCalled is false when the cooldown would refuse the election.
{
  const a = patched.indexOf('electionCalled:m&&!(Kao(t)>(e.day||0))'), anchor = patched.indexOf('{cause:"no_confidence"}');
  check(a > 0 && anchor > a && anchor - a < 1500, 'patched notice expression sits in the no-confidence step, before its election call');
  const expr = patched.slice(a + 'electionCalled:'.length, patched.indexOf(',governingPartyId:', a));
  const f = new Function('Kao', `return (e,t,m)=>(${expr})`);
  const D0 = { day: 400 };
  check(f(() => 500)(D0, {}, true) === false && f(() => 300)(D0, {}, true) === true && f(() => null)(D0, {}, true) === true &&
    f(() => 400)(D0, {}, true) === true && f(() => 500)(D0, {}, false) === false, 'electionCalled = intent and not refused by the cooldown');
  check(original.includes('electionCalled:m,governingPartyId:'), 'original reports the intent only');
}
console.log(failures ? `${failures} of ${checks} checks failed` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
