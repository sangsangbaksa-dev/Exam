/**
 * 고사장 벽시계. 시험 시간대를 테두리에 표시한다.
 */
export function Clock({
  sec,
  arc,
  size = 180,
  dark = false,
}: {
  /** 자정부터 초 */
  sec: number;
  /** 시험 구간(자정부터 초). 테두리에 칠한다 */
  arc?: { from: number; to: number; now: number };
  size?: number;
  dark?: boolean;
}) {
  const s = sec % 60;
  const m = (sec / 60) % 60;
  const h = (sec / 3600) % 12;
  const R = 92;
  // 한 시간 이내 시험은 분침 기준(분침이 그 구간을 지나면 끝), 더 길면 시침 기준으로 칠한다
  const span = arc ? arc.to - arc.from : 0;
  const period = span > 0 && span <= 3600 ? 3600 : 43200;
  const angle = (v: number) => ((v % period) / period) * 360;
  const clampArc = (sec: number) => Math.min(359.9, (sec / period) * 360);

  return (
    <svg
      className={`clock${dark ? ' clock-dark' : ''}`}
      viewBox="0 0 200 200"
      width={size}
      height={size}
      role="img"
      aria-label={`시계 ${Math.floor(sec / 3600) % 24}시 ${Math.floor(m)}분`}
    >
      <circle cx="100" cy="100" r="97" className="clock-rim" />
      <circle cx="100" cy="100" r="90" className="clock-face" />
      {arc && arc.to > arc.from && (
        <>
          <path d={arcPath(100, 100, R - 6, angle(arc.from), angle(arc.from) + clampArc(arc.to - arc.from))} className="clock-arc" />
          {arc.now > arc.from && (
            <path
              d={arcPath(100, 100, R - 6, angle(arc.from), angle(arc.from) + clampArc(Math.min(arc.now, arc.to) - arc.from))}
              className="clock-arc-done"
            />
          )}
        </>
      )}
      {Array.from({ length: 60 }, (_, i) => {
        const major = i % 5 === 0;
        const a = (i / 60) * Math.PI * 2;
        const r1 = major ? 78 : 82;
        return (
          <line
            key={i}
            x1={100 + Math.sin(a) * r1}
            y1={100 - Math.cos(a) * r1}
            x2={100 + Math.sin(a) * 87}
            y2={100 - Math.cos(a) * 87}
            className={major ? 'clock-tick-major' : 'clock-tick'}
          />
        );
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const n = i + 1;
        const a = (n / 12) * Math.PI * 2;
        return (
          <text key={n} x={100 + Math.sin(a) * 64} y={100 - Math.cos(a) * 64} className="clock-num" textAnchor="middle" dominantBaseline="central">
            {n}
          </text>
        );
      })}
      <line x1="100" y1="108" x2="100" y2="52" className="clock-hour" transform={`rotate(${h * 30} 100 100)`} />
      <line x1="100" y1="112" x2="100" y2="30" className="clock-min" transform={`rotate(${m * 6} 100 100)`} />
      <g transform={`rotate(${s * 6} 100 100)`} className="clock-sec">
        <line x1="100" y1="118" x2="100" y2="24" />
        <circle cx="100" cy="100" r="3.2" />
      </g>
    </svg>
  );
}

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const p = (a: number) => {
    const rad = ((a - 90) * Math.PI) / 180;
    return `${cx + r * Math.cos(rad)} ${cy + r * Math.sin(rad)}`;
  };
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(a1)}`;
}
