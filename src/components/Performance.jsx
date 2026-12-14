import { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts';
import { fetchPerformance } from '../tradingApi';
import firstRun from '../data/run1.json';

const signed = (n) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;
const shortDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const GUARDRAILS_DATE = '2026-12-13';

const PROBLEMS = [
  ['Too much money in one stock', 'The limit allowed $100,000 per stock, which was the entire account. At different points, AMD and DRAM each held about that much.'],
  ['Buying straight back after a loss', '23 times, the bot bought a stock again within 24 hours of selling it at a loss.'],
  ['Stop-losses that sold late', 'Some exits landed well past their limit (PLTR sold at -11.9% against a -6.5% limit). The free server could sleep between checks, and prices can jump overnight.'],
];

const FIXES = [
  'No more than $10,000 in any one stock, enforced by the server.',
  'A 24-hour wait before buying back a stock that was just sold.',
  'The "minimum in stock" rule now follows the same waiting periods as other buys.',
  'Changing the bot or placing an order now requires an admin key that the server checks.',
];

export default function Performance({ run }) {
  const [live, setLive] = useState(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState('current');

  useEffect(() => {
    setLive(null);
    setFailed(false);
    fetchPerformance().then(setLive).catch(() => setFailed(true));
  }, [run?.startedAt]);

  // Until the bot moves to a new account, the live account is the only record.
  // Afterwards the first account is shown from its saved copy.
  const showFirst = !!run && view === 'first';
  const data = showFirst ? firstRun.performance : live;
  const hasDays = data?.series.length > 0;
  const startDate = data?.startDate || '2026-06-17';
  const first = firstRun.performance;

  const stats = hasDays && [
    [`Bot since ${shortDate(startDate)}`, data.botReturn],
    ['S&P 500, same days', data.sp500Return],
    ['Difference', data.botReturn - data.sp500Return],
    ['Largest drop from a high', data.maxDrawdown],
  ];
  // Only mark the guardrails date once there is a trading day on or after it.
  const marker = !run && data?.series.find(p => p.date >= GUARDRAILS_DATE)?.date;

  return (
    <div className="at-panel">
      <h2 className="at-panel-title">Performance &amp; Lessons</h2>
      <p className="at-perf-note">
        Paper trading with simulated money.
        {run && ` The first account finished at ${signed(first.botReturn)}, against ${signed(first.sp500Return)} for the S&P 500. The current account started ${shortDate(run.startedAt.slice(0, 10))}.`}
      </p>

      {run && (
        <div className="at-perf-tabs">
          <button className={`at-interval-btn ${view === 'current' ? 'active' : ''}`} onClick={() => setView('current')}>Current account</button>
          <button className={`at-interval-btn ${view === 'first' ? 'active' : ''}`} onClick={() => setView('first')}>First account</button>
        </div>
      )}

      {!showFirst && failed && <p className="at-empty">Performance data is unavailable right now.</p>}
      {!showFirst && !failed && !live && <p className="at-empty">Loading…</p>}
      {data && !hasDays && <p className="at-empty">This account has just started. Results appear after its first trading day.</p>}

      {hasDays && (
        <>
          <div className="at-perf-stats">
            {stats.map(([label, value]) => (
              <div className="at-perf-stat" key={label}>
                <span className="at-card-label">{label}</span>
                <span className={`at-card-value ${value >= 0 ? 'pos' : 'neg'}`}>{signed(value)}</span>
              </div>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#232634" vertical={false} />
              <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 10, fill: '#6b7280' }} minTickGap={40} />
              <YAxis width={48} tickFormatter={v => `${v}%`} tick={{ fontSize: 11, fill: '#6b7280' }} />
              <Tooltip
                contentStyle={{ background: '#1a1d27', border: '1px solid #2d3148', borderRadius: 8, color: '#e2e8f0' }}
                labelFormatter={shortDate}
                formatter={(v, name) => [signed(Number(v)), name]} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine y={0} stroke="#3d4259" />
              {marker && <ReferenceLine x={marker} stroke="#6b7280" strokeDasharray="4 4" label={{ value: 'Guardrails added', fill: '#9ca3af', fontSize: 10, position: 'insideTopRight' }} />}
              <Line type="monotone" dataKey="bot" name="This bot" stroke="#4f6ef7" strokeWidth={2} dot={data.series.length < 2} isAnimationActive={false} />
              <Line type="monotone" dataKey="sp500" name="S&P 500" stroke="#f59e0b" strokeWidth={2} dot={data.series.length < 2} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </>
      )}

      <div className="at-perf-lessons">
        <div>
          <h3 className="at-overrides-title">What went wrong on the first account</h3>
          <ul>
            {PROBLEMS.map(([title, text]) => <li key={title}><strong>{title}.</strong> {text}</li>)}
          </ul>
        </div>
        <div>
          <h3 className="at-overrides-title">What I changed (Dec 13, 2026)</h3>
          <ul>{FIXES.map(f => <li key={f}>{f}</li>)}</ul>
          <h3 className="at-overrides-title">Still open</h3>
          <ul>
            <li>The stocks it picks are mostly volatile tech names that tend to fall together. A per-stock limit does not solve that.</li>
            <li>The new limits have not been backtested, and it is too early to say whether they help.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
