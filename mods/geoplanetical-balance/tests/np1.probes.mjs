// Probe for NP1 (patch np1-caretaker-deadlock), which a normal headless run never reaches: the player's caretaker
// government inside the 1.1.3 dissolution cooldown. Run by headless/prototype/probe-edits.mjs in one booted world
// (day 0, seed 12345, player 756); `code` is an async function body evaluated in the simulation bundle's scope (game
// functions by their 27016717 names, V$a.sim = the world). The probe puts the player's government in caretaker status,
// sets the last dissolution 100 days ago (cooldown open until day +265) and P3's caretaker watch, then calls the
// player's snap legislative election (Oee, cause "player", the callSnapElection path). Negative control: with NP1
// removed the 60-day call is refused by the cooldown. Test tooling only; never shipped.
// Ported to build 27016717 (game 1.2.0): the call is spa (H6e's body; Oee on 1.1.5) and the cooldown test is the game's
// shared dissolution check eKt(e, t, cause) -> { ok, reason, untilDay } (xfo on 1.1.5 returned "blocked"), which NP1
// edits 1-3 now patch. Edit 4 (the AI no-confidence path) is not reached here.

export const probes = [
  {
    id: 'np1-caretaker-60-days',
    edits: ['np1-caretaker-deadlock#1', 'np1-caretaker-deadlock#2', 'np1-caretaker-deadlock#3'],
    code: String.raw`
const e = V$a.sim, t = e.countries.get(e.playerKey);
if (!t?.pol || !gt(t)?.government) return { skipped: 'no player government' };
const inst = gt(t), gov = inst.government, day = yU(e.day);
const power = Dd(t, 'dissolve');
check(!!power?.target?.startsWith('chamber:') && Number(power.cooldownDays) > 0, 'player constitution has the dissolve power with a cooldown', JSON.stringify(power));
inst.government = { ...gov, status: 'caretaker' };
check(Qn(t)?.status === 'caretaker', 'player government set to caretaker', Qn(t)?.status);
t.pol._lastDissolutionDay = day - 100;
const until = Kao(t);
check(until === day - 100 + Number(power.cooldownDays), 'cooldown open (KGa)', String(until));
// 59 caretaker days: refused by the cooldown (P3's guard would also refuse), and nothing dissolved.
t.geobalCaretakerWatch = { governmentId: String(gov.id), sinceDay: day - 59 };
const lastBefore = t.pol._lastDissolutionDay;
const c59 = eKt(e, t, 'player'), r59 = spa(e, t).ok;
check(r59 === false && t.pol._lastDissolutionDay === lastBefore, '59 caretaker days: snap election refused', String(r59));
check(c59.reason === 'dissolution_cooldown' && c59.untilDay === day + 1, '59 caretaker days: refused by the cooldown, which opens tomorrow (NP1 edit 3)', JSON.stringify(c59));
// The helper exists only with NP1; the decisive checks below use the game's own spa and eKt.
const opens = typeof __geobalCaretakerOpens === 'function' ? __geobalCaretakerOpens(e, t) : null;
check(opens === day + 1, 'exemption opens tomorrow', String(opens));
// 60 caretaker days: the cooldown is waived for the player (the AI's deadlock rule) and P3's guard passes.
t.geobalCaretakerWatch = { governmentId: String(gov.id), sinceDay: day - 60 };
const cP = eKt(e, t, 'player'), cN = eKt(e, t, 'no_confidence');
check(cP.ok === true && cN.ok === false && cN.reason === 'dissolution_cooldown', 'eKt: player exempt, no_confidence not', JSON.stringify({ player: cP, noConfidence: cN }));
const r60 = spa(e, t).ok;
check(r60 === true && t.pol._lastDissolutionDay === day, '60 caretaker days: snap election called', JSON.stringify({ r60, last: t.pol._lastDissolutionDay }));
return { day, until, r59, r60 };
`,
  },
];
