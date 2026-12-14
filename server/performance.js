import YahooFinanceClass from 'yahoo-finance2';
import { alpaca } from './alpaca.js';

const yahooFinance = new YahooFinanceClass({ suppressNotices: ['yahooSurvey'] });

// The first account: the date of the bot's first order and its starting balance.
// After a switch to a new account, both come from the saved run instead.
const FIRST_RUN = { startedAt: '2026-06-17T16:00:00Z', startEquity: 100000 };
const CACHE_MS = 10 * 60 * 1000;

let cache = null;

const etDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);

// Daily account value from Alpaca next to the S&P 500 over the same days. Both
// come from the source records, so nothing here is hand-entered or filtered.
export async function getPerformance(run) {
  const { startedAt, startEquity } = run || FIRST_RUN;
  const startDate = etDate(new Date(startedAt));
  if (cache && cache.startedAt === startedAt && Date.now() - cache.at < CACHE_MS) return cache.data;

  const [history, chart] = await Promise.all([
    alpaca.getPortfolioHistory({ period: '1A', timeframe: '1D' }),
    yahooFinance.chart('^GSPC', { period1: new Date(`${startDate}T00:00:00Z`), period2: new Date(), interval: '1d' }),
  ]);

  const spByDate = new Map(
    (chart.quotes || []).filter(q => q.close != null).map(q => [etDate(new Date(q.date)), q.close])
  );
  const spStart = spByDate.values().next().value;

  const series = [];
  let lastSp = spStart;
  (history.timestamp || []).forEach((t, i) => {
    const date = etDate(new Date(t * 1000));
    const equity = +history.equity[i];
    if (date < startDate || !(equity > 0) || !spStart) return;
    lastSp = spByDate.get(date) ?? lastSp;
    series.push({
      date,
      bot: +((equity / startEquity - 1) * 100).toFixed(2),
      sp500: +((lastSp / spStart - 1) * 100).toFixed(2),
    });
  });
  let peak = startEquity;
  let maxDrawdown = 0;
  for (const p of series) {
    const equity = startEquity * (1 + p.bot / 100);
    peak = Math.max(peak, equity);
    maxDrawdown = Math.min(maxDrawdown, (equity / peak - 1) * 100);
  }

  const last = series[series.length - 1];
  // A brand new account has no days yet; the page says so.
  const data = { startDate, startEquity, series, botReturn: last?.bot ?? null, sp500Return: last?.sp500 ?? null, maxDrawdown: +maxDrawdown.toFixed(2) };
  cache = { at: Date.now(), startedAt, data };
  return data;
}
