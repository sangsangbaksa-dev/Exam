import { useState } from 'react';
import { parseKeyString } from '../engine/grading';
import type { ExamSet, SubjectSpec } from '../engine/types';

export function AnswerKeyEditor({ set, spec, onChange }: { set: ExamSet; spec: SubjectSpec; onChange: (s: ExamSet) => void }) {
  const [paste, setPaste] = useState('');
  const count = set.count;
  const total = Math.round(Array.from({ length: count }, (_, i) => set.points[i + 1] ?? spec.pointOptions[0]).reduce((a, b) => a + b, 0) * 10) / 10;
  const filled = Object.values(set.answerKey).filter(Boolean).length;
  const options = [...new Set(spec.pointOptions)].sort((a, b) => a - b);

  const setKey = (q: number, v: string) => {
    const answerKey = { ...set.answerKey };
    if (!v) delete answerKey[q];
    else answerKey[q] = v;
    onChange({ ...set, answerKey });
  };

  const cyclePoints = (q: number) => {
    const cur = set.points[q] ?? spec.pointOptions[0];
    const i = options.indexOf(cur);
    onChange({ ...set, points: { ...set.points, [q]: options[(i + 1) % options.length] } });
  };

  const applyPaste = () => {
    const parsed = parseKeyString(paste, count, set.shortAnswers);
    if (!Object.keys(parsed).length) return;
    onChange({ ...set, answerKey: { ...set.answerKey, ...parsed } });
    setPaste('');
  };

  return (
    <div className="key-editor">
      <div className="key-paste">
        <label className="field" style={{ flex: 1 }}>
          <span>정답 한 번에 입력</span>
          <input
            className="input"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyPaste()}
            placeholder={set.shortAnswers.length ? '1 3 5 2 … 단답형은 띄어서: 12 7 105' : '13524 21435 … 붙여 써도 됩니다'}
          />
        </label>
        <button className="btn" onClick={applyPaste} disabled={!paste.trim()}>
          채우기
        </button>
      </div>
      <p className="tiny muted">
        {filled}/{count}문항 입력 · 배점 합계 {total}점
        {total !== spec.maxScore && spec.grading !== 'none' ? ` (만점 ${spec.maxScore}점과 다릅니다. 배점 칸을 눌러 바꾸세요)` : ''}
      </p>
      <div className="key-grid">
        {Array.from({ length: count }, (_, i) => i + 1).map((q) => {
          const short = set.shortAnswers.includes(q);
          const v = set.answerKey[q] ?? '';
          const pts = set.points[q] ?? spec.pointOptions[0];
          return (
            <div key={q} className={`key-row${v ? ' is-filled' : ''}`}>
              <span className="key-num">{q}</span>
              {short ? (
                <input
                  className="input key-short"
                  inputMode="numeric"
                  value={v}
                  maxLength={3}
                  aria-label={`${q}번 정답`}
                  onChange={(e) => setKey(q, e.target.value.replace(/\D/g, '').slice(0, 3))}
                />
              ) : (
                <span className="key-choices" role="radiogroup" aria-label={`${q}번 정답`}>
                  {['1', '2', '3', '4', '5'].map((c) => (
                    <button key={c} role="radio" aria-checked={v === c} className={v === c ? 'is-on' : ''} onClick={() => setKey(q, v === c ? '' : c)}>
                      {c}
                    </button>
                  ))}
                </span>
              )}
              {options.length > 1 ? (
                <button className={`key-pts p-${String(pts).replace('.', '_')}`} onClick={() => cyclePoints(q)} aria-label={`${q}번 배점 ${pts}점, 눌러서 바꾸기`}>
                  {pts}
                </button>
              ) : (
                <span className="key-pts">{pts}</span>
              )}
            </div>
          );
        })}
      </div>
      {spec.grading === 'relative' && (
        <div className="cuts">
          <p className="small">
            원점수 등급컷 <span className="muted tiny">(선택. 입력하면 등급을 추정합니다)</span>
          </p>
          <div className="cuts-row">
            {Array.from({ length: 8 }, (_, i) => (
              <label key={i} className="cut">
                <span>{i + 1}등급</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={Number.isFinite(set.cuts?.[i]) ? String(set.cuts![i]) : ''}
                  onChange={(e) => {
                    const cuts = [...(set.cuts ?? [])];
                    const n = parseFloat(e.target.value);
                    cuts[i] = Number.isFinite(n) ? n : NaN;
                    while (cuts.length && !Number.isFinite(cuts[cuts.length - 1])) cuts.pop();
                    onChange({ ...set, cuts });
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
