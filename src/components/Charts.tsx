import { useState } from 'react';
import type { QuestionResult } from '../engine/grading';
import { fmtDuration } from '../engine/schedule';
import type { Lap, Leave } from '../engine/types';

/**
 * 마킹 타임라인: 가로축 시간, 세로축 문항 번호. 처음 마킹은 점, 답을 바꾼 마킹은 속 빈 점.
 * 정답/오답은 색과 모양(점 / ×) 두 가지로 구분한다.
 */
export function MarkTimeline({
  events,
  results,
  laps,
  leaves,
  durationSec,
  count,
}: {
  events: { t: number; q: number; v: string | null }[];
  results: QuestionResult[];
  laps: Lap[];
  leaves: Leave[];
  durationSec: number;
  count: number;
}) {
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const W = 720;
  const H = Math.max(220, Math.min(420, count * 8 + 60));
  const m = { l: 34, r: 12, t: 14, b: 30 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const x = (t: number) => m.l + (Math.min(durationSec, Math.max(0, t)) / durationSec) * iw;
  const y = (q: number) => m.t + ((q - 0.5) / count) * ih;
  const byQ = new Map(results.map((r) => [r.q, r]));
  const marks = events.filter((e) => e.v != null && !String(e.v).includes('_'));
  const seen = new Set<number>();
  const pts = marks.map((e) => {
    const first = !seen.has(e.q);
    seen.add(e.q);
    return { ...e, first };
  });
  const tickStep = durationSec > 3600 ? 1200 : durationSec > 1800 ? 600 : 300;
  const ticks = Array.from({ length: Math.floor(durationSec / tickStep) + 1 }, (_, i) => i * tickStep);
  const qTicks = [1, ...Array.from({ length: Math.floor(count / 5) }, (_, i) => (i + 1) * 5)].filter((q, i, a) => a.indexOf(q) === i && q <= count);

  return (
    <figure className="chart">
      <div className="chart-legend tiny">
        <span>
          <svg width="12" height="12">
            <circle cx="6" cy="6" r="4" fill="var(--ink)" />
          </svg>
          맞힌 마킹
        </span>
        <span>
          <svg width="12" height="12">
            <path d="M2 2l8 8M10 2l-8 8" stroke="var(--pen)" strokeWidth="2" />
          </svg>
          틀린 마킹
        </span>
        <span>
          <svg width="12" height="12">
            <circle cx="6" cy="6" r="3.5" fill="none" stroke="var(--ink-2)" strokeWidth="1.5" />
          </svg>
          답을 바꾼 순간
        </span>
        <span>
          <svg width="14" height="12">
            <rect x="1" y="1" width="12" height="10" fill="rgba(226,38,28,0.12)" />
          </svg>
          화면 이탈
        </span>
      </div>
      <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="시간에 따른 문항별 마킹 기록">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={m.t} y2={m.t + ih} className="chart-grid" />
              <text x={x(t)} y={H - 10} textAnchor="middle" className="chart-axis">
                {Math.round(t / 60)}분
              </text>
            </g>
          ))}
          {qTicks.map((q) => (
            <text key={q} x={m.l - 8} y={y(q)} textAnchor="end" dominantBaseline="central" className="chart-axis">
              {q}
            </text>
          ))}
          {leaves.map((l, i) => (
            <rect key={i} x={x(l.t)} y={m.t} width={Math.max(2, x(l.t + l.dur) - x(l.t))} height={ih} fill="rgba(226,38,28,0.12)" />
          ))}
          {laps.map((l, i) => (
            <g key={i}>
              <line x1={x(l.t)} x2={x(l.t)} y1={m.t} y2={m.t + ih} className="chart-lap" />
              <text x={x(l.t) + 3} y={m.t + 9} className="chart-lap-label">
                {l.label}
              </text>
            </g>
          ))}
          <line x1={m.l} x2={m.l + iw} y1={m.t + ih} y2={m.t + ih} className="chart-base" />
          {pts.map((p, i) => {
            const r = byQ.get(p.q);
            const final = r?.mine === p.v;
            const wrong = r?.key != null && String(p.v).replace(/^_+/, '').replace(/^0+(?=\d)/, '') !== r.key;
            const cx = x(p.t);
            const cy = y(p.q);
            const text = `${p.q}번 · ${fmtDuration(p.t)}에 ${p.v?.replace(/^_+/, '')}번 마킹${final ? '' : ' (나중에 바꿈)'}${r?.key ? ` · 정답 ${r.key}` : ''}`;
            const onEnter = () => setHover({ x: (cx / W) * 100, y: (cy / H) * 100, text });
            if (!p.first)
              return (
                <circle key={i} cx={cx} cy={cy} r={4.5} fill="var(--sheet)" stroke="var(--ink-2)" strokeWidth={1.6} onMouseEnter={onEnter}>
                  <title>{text}</title>
                </circle>
              );
            return wrong ? (
              <g key={i} onMouseEnter={onEnter}>
                <rect x={cx - 7} y={cy - 7} width={14} height={14} fill="transparent" />
                <path d={`M${cx - 4} ${cy - 4}l8 8M${cx + 4} ${cy - 4}l-8 8`} stroke="var(--pen)" strokeWidth={2.2} strokeLinecap="round" />
                <title>{text}</title>
              </g>
            ) : (
              <circle key={i} cx={cx} cy={cy} r={4.5} fill="var(--ink)" stroke="var(--sheet)" strokeWidth={2} onMouseEnter={onEnter}>
                <title>{text}</title>
              </circle>
            );
          })}
        </svg>
        {hover && (
          <div className="chart-tip" style={{ left: `${hover.x}%`, top: `${hover.y}%` }}>
            {hover.text}
          </div>
        )}
      </div>
    </figure>
  );
}

/** 랩 구간을 한 줄 막대로 */
export function LapBar({ segments, total }: { segments: { label: string; from: number; to: number }[]; total: number }) {
  return (
    <div className="lapbar">
      <div className="lapbar-track" role="img" aria-label="구간별 시간">
        {segments.map((s, i) => (
          <div
            key={i}
            className={`lapbar-seg s${i % 2}`}
            style={{ width: `${((s.to - s.from) / total) * 100}%` }}
            title={`${s.label} ${fmtDuration(s.to - s.from)}`}
          />
        ))}
      </div>
      <ol className="lapbar-list">
        {segments.map((s, i) => (
          <li key={i}>
            <span className={`lapbar-key s${i % 2}`} aria-hidden="true" />
            <span>{s.label}</span>
            <strong>{fmtDuration(s.to - s.from)}</strong>
            <span className="muted tiny">
              {fmtDuration(s.from)}–{fmtDuration(s.to)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** 점수 추이 (과목 하나, 한 계열) */
export function ScoreTrend({ points, max, tone }: { points: { at: number; score: number; label: string }[]; max: number; tone: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 420;
  const H = 170;
  const m = { l: 34, r: 14, t: 14, b: 24 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = points.length;
  const x = (i: number) => m.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const lo = Math.max(0, Math.floor((Math.min(...points.map((p) => p.score)) - max * 0.1) / (max / 10)) * (max / 10));
  const y = (v: number) => m.t + ih - ((v - lo) / (max - lo)) * ih;
  const grid = [lo, (lo + max) / 2, max];
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.score)}`).join(' ');
  return (
    <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="회차별 원점수">
        {grid.map((g) => (
          <g key={g}>
            <line x1={m.l} x2={m.l + iw} y1={y(g)} y2={y(g)} className="chart-grid" />
            <text x={m.l - 6} y={y(g)} textAnchor="end" dominantBaseline="central" className="chart-axis">
              {Math.round(g)}
            </text>
          </g>
        ))}
        {n > 1 && <path d={d} fill="none" stroke={tone} strokeWidth={2} strokeLinejoin="round" />}
        {points.map((p, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect x={x(i) - 12} y={m.t} width={24} height={ih} fill="transparent" />
            <circle cx={x(i)} cy={y(p.score)} r={hover === i ? 6 : 4.5} fill={tone} stroke="var(--sheet)" strokeWidth={2} />
          </g>
        ))}
        {n > 0 && (
          <text x={x(n - 1)} y={y(points[n - 1].score) - 10} textAnchor={n === 1 ? 'middle' : 'end'} className="chart-value">
            {points[n - 1].score}
          </text>
        )}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(points[hover].score) / H) * 100}%` }}>
          {points[hover].label} · {points[hover].score}점
        </div>
      )}
    </div>
  );
}

/** 가로 막대 (한 계열) */
export function HBars({ rows, unit = '' }: { rows: { label: string; value: number }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="hbars-label">{r.label}</span>
          <span className="hbars-track">
            <span className="hbars-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="hbars-value">
            {r.value}
            {unit}
          </span>
        </li>
      ))}
    </ul>
  );
}
