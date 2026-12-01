// Probes for the 2026-11-18 batch: edits a normal headless run never reaches (coverage, .cache/fixes-overnight).
// Run by headless/prototype/probe-edits.mjs in one booted world (seed 12345, player 756) advanced --days 190 (IO15's probe was removed: IO15 is parked). Each `code` is an async function body evaluated in the simulation bundle's
// scope (27016717 names; V$a.sim = the world). Every probe builds its precondition from real world objects and calls
// the game path the patch sits on; the decisive checks use the game's own functions, so a negative control (the
// patch's edits neutralised) fails on behaviour, not on a missing helper. Test tooling only; never shipped.
// Ported to build 27016717 (game 1.2.0): the CB8 probe was dropped with the patch (retired: 1.1.9 removed warhead yield
// and reliability from the game data).

export const probes = [
  {
    id: 'x3-earth-metal-price',
    edits: ['x3-lunar-metal-earth-price#1'],
    code: String.raw`
const e = V$a.sim, t = e.countries.get(e.playerKey);
const v = Iye(e, t, { refined_space_metals: 1000 });
check(v > 0 && v < 0.05, '1000 t of returned metal valued at the Earth price (about 0.01 bn)', String(v));
check(kje === 0.08, 'module-order credit per tonne unchanged (kje = 0.08; w3t on 1.1.5)', String(kje));
return { value: v, kje };
`,
  },
  {
    id: 'v24-departure-clamp',
    edits: ['v24-migration-clamp#1', 'v24-migration-clamp#2'],
    code: String.raw`
const e = V$a.sim;
let threw = null, r = null;
try { r = rpA(e, [{ sourceRef: { kind: 'stateless', provinceKey: '__geobal_probe_missing__' }, actualAmountM: 1 }]); } catch (x) { threw = String(x.message || x); }
check(threw === null, 'a departure from a missing province does not throw', threw || '');
check(r === 0, 'nothing removed for a missing province', String(r));
let nm = null;
for (const p of e.world?.provByKey?.values?.() || []) if ((p.__polityKey || p.__countryKey) === '__nomans' && p.__pop > 0) { nm = p; break; }
let clamp = null;
if (nm) {
  const pop0 = nm.__pop; let t2 = null, r2 = null;
  try { r2 = rpA(e, [{ sourceRef: { kind: 'stateless', provinceKey: nm.__provKey }, actualAmountM: pop0 + 5 }]); } catch (x) { t2 = String(x.message || x); }
  check(t2 === null && Math.abs(r2 - pop0) < 1e-9 && nm.__pop === 0, 'a departure larger than the stateless population is clamped to it', JSON.stringify({ t2, r2, pop0, after: nm.__pop }));
  nm.__pop = pop0; clamp = { pop0, r2 };
}
// The monthly migration step (hHt): a stateless departure larger than its province holds is scaled down before it
// is applied (here the province does not exist, so to zero), instead of reaching the departure step at full size.
const flow = { kind: 'probe', sourceRef: { kind: 'stateless', provinceKey: '__geobal_probe_missing__' }, amountM: 1 };
let t3 = null;
try { EfA(e, [flow], 1); } catch (x) { t3 = String(x.message || x); }
check(t3 === null && flow.actualAmountM === 0, 'the migration step scales an impossible stateless departure to what the province holds', JSON.stringify({ t3, actual: flow.actualAmountM }));
return { r, clamp: clamp || 'no stateless province in this world', scaled: flow.actualAmountM };
`,
  },
  {
    id: 'n1-members-bound-and-released',
    edits: ['n1-un-sanctions-all-members#1', 'n1-un-sanctions-all-members#2'],
    code: String.raw`
const e = V$a.sim;
const council = new Set(cle(e).map(String));
const target = [...e.countries.keys()].sort().find(k => k !== e.playerKey && !council.has(k) && jR(e.countries.get(k)) && !(e.sanctions || []).some(r => r.targetKey === k));
const nonCouncil = [...e.countries.keys()].sort().find(k => k !== target && k !== e.playerKey && !council.has(k) && jR(e.countries.get(k)) && yc(e, k, k, 'diplomacy'));
const observer = [...e.countries.keys()].sort().find(k => k !== target && !jR(e.countries.get(k)) && yc(e, k, k, 'diplomacy'));
const sponsor = [...council].sort().find(k => k !== target);
e.un.dossiers.push({ id: 'probe:n1:dossier', kind: 'aggression', warId: 'probe:n1:war', status: 'open', targetKey: target });
e.un.resolutions.push({ id: 'probe:n1:res', type: 'sanctions', status: 'draft', targetKey: target, sponsorKey: sponsor, dossierId: 'probe:n1:dossier', voteDay: e.day, decisionIds: {} });
const orig = yda; let adopted = null;
try { yda = () => 'yes'; adopted = m$r(e, 'probe:n1:res'); } finally { yda = orig; }
check(adopted === true, 'the probe resolution is adopted (every Council member votes yes)', String(adopted));
const reg = (e.sanctions || []).find(r => r.sourceTypeId === 'un_resolution' && r.sourceId === 'probe:n1:res');
const parts = new Set((reg?.participants || []).map(p => String(p.countryKey)));
check(!!reg && parts.has(nonCouncil), 'a UN member outside the Council is bound', JSON.stringify({ nonCouncil, n: parts.size }));
check(!observer || !parts.has(observer), 'a non-member (observer) is not bound', String(observer));
check(!parts.has(String(e.playerKey)), 'the player, who did not vote, is not bound');
check(reg?.initiatorKey === sponsor, 'the sponsor is recorded as initiator', JSON.stringify({ init: reg?.initiatorKey, sponsor }));
oh(e);
const after = new Set((reg?.participants || []).map(p => String(p.countryKey)));
check(!after.has(nonCouncil) && [...after].every(k => council.has(k)), 'when the war is over, the members bound only by this rule are released; yes voters stay', JSON.stringify({ left: after.size }));
return { target, sponsor, nonCouncil, observer, bound: parts.size, after: after.size };
`,
  },
  {
    id: 'p20-first-year-refused',
    edits: ['p20-snap-presidential-guards#1'],
    code: String.raw`
const e = V$a.sim, a = e.player, inst = gt(a), day = yU(e.day);
if (W6e(e, a.pol)) return { skipped: 'reform freeze active' };
const org = nt(a, 'head_of_state');
const off = inst.offices?.[org];
check(!!off, 'the player has a head-of-state office', String(org));
const offSaved = off ? { ...off } : null, contests0 = inst.contests;
inst.offices = { ...inst.offices, [org]: { ...off, mandate: { ...(off?.mandate || {}), startedDay: day - 100 } } };
const contest = { id: 'probe:p20', type: 'office', targetOrganId: 'head_of_state', termYears: 5, nextDay: day + 1500 };
inst.contests = { ...contests0, 'probe:p20': contest };
// The election step itself is replaced for the probe (the constructed contest is not a real transition), so the
// decisive check is that the guard refuses before the game reaches it.
const onPres = e._onPresidential; let reached = false;
e._onPresidential = () => { reached = true; return { ok: false, reason: 'probe' }; };
let r = null, threw = null;
try { r = lpa(e, 'probe:p20'); } catch (x) { threw = String(x.message || x); } finally { e._onPresidential = onPres; }
check(threw === null && r === false && !reached, 'a snap presidential election 100 days into the mandate is refused by the first-year guard, before the election step', JSON.stringify({ r, threw, reached }));
check(inst.contests['probe:p20']?.nextDay === day + 1500, 'the scheduled vote is unchanged');
inst.contests = contests0; inst.offices = { ...inst.offices, [org]: offSaved };
return { org, r, day };
`,
  },
];
