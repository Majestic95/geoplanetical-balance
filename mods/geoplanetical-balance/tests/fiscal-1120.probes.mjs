// Targeted probe for a fiscal edit of the 2026-11-20 batch that ordinary headless runs may not reach (written for build 26734764, ported to 27016717).
// Run with: node --max-old-space-size=6000 headless/prototype/probe-edits.mjs mods/geoplanetical-balance/tests/fiscal-1120.probes.mjs
// Each `code` runs in the modded bundle's scope in one booted day-0 world. Uses 27016717 names (session host V$a.sim).
// Test tooling only; never shipped.

export const probes = [
  {
    // W9: BPa (monthly AI defence budget, holds aiBudgetAnchor||=) subtracts __geobalW9(s) from its target at war:
    // 0.4 x max(pressure ramp .7 -> 1, debt ramp 80 -> 100%). A real AI country at war with fiscal pressure at most
    // 0.7 is taken (so only the debt ramp moves), and BPa runs for it alone twice, with debtRatio 50 and then 100.
    // aB (the budget commit) is replaced for the two calls by a recorder, and the country's anchor, spend and debt
    // ratio are restored, so the world is unchanged. Effect: the recorded defence line is lower at 100% debt by
    // 0.4 x the month's closing share; on the unmodded game the two are equal (negative control).
    // 1.2.0: BPa skips a country with neither a budget anchor nor a force-plan strategy (the first force-plan review is
    // day 91), so in a day-0 world the probe gives the country, for the two calls only, the anchor the game's own first
    // pass would create ({ budgetGdpPct: current spending, desireGdpPct: Hgo's desire }); W8/W9 sit outside that anchor.
    id: 'w9-war-defence-fiscal-term',
    edits: ['w9-war-defence-fiscal-term#1', 'w9-war-defence-fiscal-term#2'],
    code: String.raw`
const S = V$a.sim, pk = S.playerKey;
const ai = [...S.countries.values()].filter(c => c.key !== pk && c.atWar && c.forces && c.brain && !S.playerControlsGovernment(c) &&
  Number(Un(c).pressure) <= 0.7);
if (!check(ai.length > 0, 'an AI country at war with fiscal pressure at most 0.7', { count: ai.length })) return null;
const c = ai[0], key = String(c.key);
const hadAnchor = Object.prototype.hasOwnProperty.call(c.forces, 'aiBudgetAnchor');
const gated = !hadAnchor && !c.forces.forcePlan?.strategy;
const anchor0 = hadAnchor ? JSON.parse(JSON.stringify(c.forces.aiBudgetAnchor))
  : gated ? { budgetGdpPct: Number(c.spend?.mil) || 0, desireGdpPct: Hgo(c, RHe(S, c, kHe(S)), Un(c).pressure) } : null;
check(!gated || Number.isFinite(anchor0.desireGdpPct), 'temporary anchor for the 1.2.0 force-plan gate', gated ? anchor0 : 'not needed');
const hadDebt = Object.prototype.hasOwnProperty.call(c, 'debtRatio'), debt0 = c.debtRatio, mil0 = c.spend && c.spend.mil;
const A2real = aB;
const run = debt => {
  let got = null;
  if (anchor0) c.forces.aiBudgetAnchor = JSON.parse(JSON.stringify(anchor0)); else delete c.forces.aiBudgetAnchor;
  c.debtRatio = debt;
  if (c.spend) c.spend.mil = mil0;
  aB = (e, l, h) => { if (String(l.key) === key) got = h.spending.mil; return { ok: true }; };
  try { BPa(S, 91, null, null, new Set([key])); } finally { aB = A2real; }
  return got == null ? Number(c.spend && c.spend.mil) : got;
};
let low, high;
try { low = run(50); high = run(100); }
finally {
  aB = A2real;
  if (hadAnchor) c.forces.aiBudgetAnchor = anchor0; else delete c.forces.aiBudgetAnchor;
  if (hadDebt) c.debtRatio = debt0; else delete c.debtRatio;
  if (c.spend) c.spend.mil = mil0;
}
const out = { key, pressure: Un(c).pressure, debtRatio: debt0, milAt50: low, milAt100: high, diff: low - high };
check(Number.isFinite(low) && Number.isFinite(high) && low - high > 1e-6, 'at war, 100% debt gives a lower defence line than 50% (restraint observed)', out);
return out;
`,
  },
];
