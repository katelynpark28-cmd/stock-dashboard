// Saves the current Alpaca paper account's record to src/data/run1.json so it
// stays on the site after the keys change. Read-only. Run it from the repo root
// while .env still holds the OLD account's keys:  node scripts/archive-run.mjs
import fs from 'fs';
import { alpaca, getPositions, getAccountSummary } from '../server/alpaca.js';
import { getPerformance } from '../server/performance.js';

const SITE = 'https://stock-dashboard-mzo0.onrender.com';

const live = await (await fetch(`${SITE}/api/trader`)).json();
const [account, positions, performance] = await Promise.all([getAccountSummary(), getPositions(), getPerformance()]);

// Every order the account ever placed, oldest first (Alpaca pages at 500).
const orders = [];
let until;
for (;;) {
  const page = await alpaca.getOrders({ status: 'all', limit: 500, direction: 'desc', until });
  orders.push(...page);
  if (page.length < 500) break;
  until = page[page.length - 1].submitted_at;
}
const filled = orders.filter(o => +o.filled_qty > 0).reverse();

// The live journal has the reasons but keeps only the latest 200 entries, so
// build from the order list and attach the matching entry where one exists.
const unused = [...live.executedTrades];
const held = {};
const journal = filled.map(o => {
  const qty = +o.filled_qty;
  const price = +o.filled_avg_price;
  const at = new Date(o.submitted_at).getTime();
  // Nearest entry wins. Orders placed after hours can carry a next-day
  // timestamp, so allow the entry to be up to a day earlier than the order.
  const gap = (e) => at - new Date(e.time).getTime();
  const match = unused
    .filter(e => e.symbol === o.symbol && e.action === o.side && gap(e) > -5 * 60000 && gap(e) < 24 * 3600000)
    .sort((a, b) => Math.abs(gap(a)) - Math.abs(gap(b)))[0] ?? null;
  if (match) unused.splice(unused.indexOf(match), 1);

  const h = held[o.symbol] ??= { qty: 0, cost: 0 };
  let pl = null, plPct = null;
  if (o.side === 'buy') {
    h.qty += qty;
    h.cost += qty * price;
  } else if (h.qty > 0) {
    const avg = h.cost / h.qty;
    pl = +((price - avg) * qty).toFixed(2);
    plPct = +((price / avg - 1) * 100).toFixed(2);
    h.cost -= avg * qty;
    h.qty -= qty;
    if (h.qty < 1e-6) { h.qty = 0; h.cost = 0; }
  }

  return {
    time: match?.time ?? o.submitted_at,
    symbol: o.symbol,
    action: o.side,
    note: match?.note ?? (o.side === 'buy' ? `bought ~$${(qty * price).toFixed(0)}` : `sold ${qty} shares`),
    reason: match?.reason ?? null,
    price: match?.price ?? price,
    ...(o.side === 'sell' && { pl: match?.pl ?? pl, plPct: match?.plPct ?? plPct }),
  };
}).reverse();

fs.writeFileSync('src/data/run1.json', JSON.stringify({
  savedAt: new Date().toISOString(),
  finalEquity: account.equity,
  openPositions: positions.map(p => ({ symbol: p.symbol, qty: p.qty, avgEntry: p.avgEntry, current: p.current })),
  performance,
  journal,
}));
console.log({ trades: journal.length, withReason: journal.filter(j => j.reason).length, unmatchedJournalEntries: unused.length, botReturn: performance.botReturn, sp500Return: performance.sp500Return, finalEquity: account.equity, days: performance.series.length });
process.exit(0);
