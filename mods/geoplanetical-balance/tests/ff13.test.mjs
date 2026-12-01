// FF13 function test, on the game's own functions taken from the original and the patched bundle: a restructured bond
// in another country's currency is capped on that currency's expected inflation, with the game's own rule.
// (SC15 was retired on game 1.2.0: the game's hunger cause test now uses ordered imports itself.)
// Build 27016717 (game 1.2.0).
// Usage: node --max-old-space-size=4000 mods/geoplanetical-balance/tests/ff13.test.mjs (from the repo root)
// Ported to build 27016717 (game 1.2.0); names and offsets in older comments are history.
import { readFileSync } from 'node:fs';
import { workspaceBuild as pinnedBuild, buildAll, bundlePath, MODS_DIR } from 'geoplanetical-modloader/patcher/build.mjs';
import { loadMods } from 'geoplanetical-modloader/patcher/mods.mjs';

const build = pinnedBuild();
const original = readFileSync(bundlePath(build, 'simulation-worker.bundle.js'), 'utf8');
const patched = buildAll(build, loadMods(MODS_DIR, { only: ['geoplanetical-balance'] })).get('simulation-worker.bundle.js').text;
let failures = 0, checks = 0;
const check = (ok, what, detail = '') => { checks++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); if (!ok) failures++; };
const between = (text, from, to, max = 3000) => {
  const i = text.indexOf(from), j = text.indexOf(to, i);
  if (i < 0 || j < 0 || j - i > max) throw new Error(`${from} not found`);
  return text.slice(i, j + to.length);
};
const Tw = (e, t = 0) => (Number.isFinite(Number(e)) ? Number(e) : t);

// ---- FF13 ----
const XHA = 'function gQA(', XHA_END = 'return a}';
const g1oSrc = between(patched, 'function yVr(e){', 'Gkt)}');
check(g1oSrc === between(original, 'function yVr(e){', 'Gkt)}'), 'FF13: the cap rule (g1o) is the game\'s, unchanged');
check(patched.includes('let A=gQA(e.finance,t.key,yVr(t),t,e);') && !patched.includes('let A=gQA(e.finance,t.key,yVr(t));'), 'FF13: the caller passes the country and the world');
check((patched.match(/gQA\(/g) || []).length === 2, 'FF13: one definition and one caller, as in the game', String((patched.match(/gQA\(/g) || []).length));
const restructure = text => new Function('Qt', 'k0', 'Gkt', `${between(text, 'function bi(e,t,A=!0){', '):[]}')};${g1oSrc};${between(text, XHA, XHA_END)}; return {Xha:gQA, g1o:yVr};`)(Tw, 1.5, 0.4);
const R = { o: restructure(original), p: restructure(patched) };
const lot = (id, currencyCode, coupon, terms = {}) => ({ id, active: true, currencyCode, terms: { defaultStatus: 'restructured', monetized: false, couponRatePct: coupon, ...terms } });
const finance = lots => ({ sovereigns: { K: { lotIds: lots.map(l => l.id) } }, instruments: Object.fromEntries(lots.map(l => [l.id, l])) });
// The world's currency records, keyed by code as the game keys them; trend (money) inflation differs from expected on purpose.
const world = (table = { USD: 3, EUR: 2.2, ARS: 100, CHF: -3 }) => table && { currencies: new Map(Object.entries(table).map(([code, inflExp]) => [code, { code, inflExp, moneyInflation: inflExp + 5, dead: false }])) };
const run = (k, c, lots, table, w = world(table)) => {
  const f = finance(lots.map(l => structuredClone(l)), table);
  const n = k === 'o' ? R.o.Xha(f, 'K', R.o.g1o(c)) : R.p.Xha(f, 'K', R.p.g1o(c), c, w);
  return { n, c: Object.fromEntries(Object.values(f.instruments).map(l => [l.id, l.terms.couponRatePct])) };
};
const near = (a, b) => Math.abs(a - b) < 1e-9;
{
  const hi = { key: 'K', ccyCode: 'ARS', inflExp: 100 };
  const lots = [lot('usd', 'USD', 8), lot('ars', 'ARS', 120), lot('mon', 'USD', 9, { monetized: true }), lot('cur', 'USD', 9, { defaultStatus: 'current' }), { ...lot('old', 'USD', 9), active: false }];
  const o = run('o', hi, lots), p = run('p', hi, lots);
  check(o.c.usd === 8, 'FF13 original: a 100%-inflation defaulter keeps its full 8% dollar coupon (cap 101.9%)', String(o.c.usd));
  check(near(p.c.usd, 4.9), 'FF13 patched: its dollar coupon is capped at dollar inflation + 1.9', String(p.c.usd));
  check(near(o.c.ars, 101.9) && near(p.c.ars, 101.9), 'FF13: a home-currency lot keeps the home cap', `${o.c.ars} / ${p.c.ars}`);
  check(p.c.mon === 9 && p.c.cur === 9 && p.c.old === 9, 'FF13: monetised, not restructured and inactive lots are untouched, as before');
  check(o.n === 1 && p.n === 2, 'FF13: the count of capped lots (which triggers the projection refresh) counts the new caps', `${o.n} / ${p.n}`);
}
{
  const lo = { key: 'K', ccyCode: 'CHF', inflExp: 0.5 };
  const o = run('o', lo, [lot('usd', 'USD', 6), lot('eur', 'EUR', 3.5)]), p = run('p', lo, [lot('usd', 'USD', 6), lot('eur', 'EUR', 3.5)]);
  check(near(o.c.usd, 2.4) && near(o.c.eur, 2.4), 'FF13 original: a 0.5%-inflation defaulter has dollar and euro coupons cut to 2.4%', `${o.c.usd}, ${o.c.eur}`);
  check(near(p.c.usd, 4.9) && p.c.eur === 3.5, 'FF13 patched: dollar capped at 4.9%, a 3.5% euro coupon under the 4.1% euro cap is kept', `${p.c.usd}, ${p.c.eur}`);
}
{
  const c = { key: 'K', ccyCode: 'ARS', inflExp: 50 };
  check(near(run('p', c, [lot('x', 'XYZ', 9)]).c.x, 3.9), 'FF13: a currency missing from the table uses the rule\'s own 2% fallback (cap 3.9%)');
  check(near(run('p', c, [lot('x', 'USD', 9)], null).c.x, 3.9), 'FF13: no currency records at all, same fallback');
  const dead = world(); dead.currencies.get('USD').dead = true;
  check(near(run('p', c, [lot('x', 'USD', 9)], undefined, dead).c.x, 3.9), 'FF13: a retired currency uses the fallback, not its last reading');
  check(near(run('p', c, [lot('x', 'USD', 9)], { USD: 2 }).c.x, 3.9), 'FF13: the cap reads expected inflation (2% + 1.9), not the 7% trend inflation');
  check(run('p', c, [lot('chf', 'CHF', 1)]).c.chf === 0, 'FF13: a deflating currency gets the rule\'s floor of 0, as the home path does');
  check(near(run('p', { key: 'K', ccy: { code: 'USD' }, inflExp: 50 }, [lot('u', 'USD', 60)]).c.u, 51.9), 'FF13: the home currency also comes from ccy.code (a dollarised country\'s dollar lots are home lots)');
  check(near(run('p', { key: 'K', inflExp: 50 }, [lot('u', 'USD', 60)]).c.u, 51.9), 'FF13: no currency on the country means USD, the game\'s own default');
  check(near(run('p', { key: 'K', ccyCode: 'EUR', inflExp: 1 }, [lot('e', 'EUR', 5)]).c.e, 2.9), 'FF13: a euro member\'s euro lots keep the home cap');
  check(near(run('p', c, [{ ...lot('n', undefined, 60) }]).c.n, 51.9), 'FF13: a lot with no currency code keeps the home cap');
  const f = finance([lot('usd', 'USD', 8)]);
  check(R.p.Xha(f, 'K', 101.9) === 0 && f.instruments.usd.terms.couponRatePct === 8, 'FF13: called without the country, it behaves as the game did');
  const a = run('p', c, [lot('usd', 'USD', 8), lot('eur', 'EUR', 8)]), b = run('p', c, [lot('usd', 'USD', 8), lot('eur', 'EUR', 8)]);
  check(JSON.stringify(a) === JSON.stringify(b), 'FF13: the same state gives the same caps (no hidden inputs)');
}

console.log(failures ? `${failures} of ${checks} checks FAILED` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
