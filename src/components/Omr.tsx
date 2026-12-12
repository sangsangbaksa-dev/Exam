import { memo, useMemo } from 'react';
import type { QuestionResult } from '../engine/grading';
import type { SubjectSpec } from '../engine/types';

export interface OmrProps {
  spec: SubjectSpec;
  answers: Record<number, string>;
  flags?: Record<number, boolean>;
  locked?: boolean;
  current?: number | null;
  taping?: number | null;
  results?: QuestionResult[];
  onPick?: (q: number, v: string | null) => void;
  onFlag?: (q: number) => void;
  onFocusQ?: (q: number) => void;
  title?: string;
  compact?: boolean;
}

const CHOICES = ['1', '2', '3', '4', '5'];
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export const Omr = memo(function Omr(props: OmrProps) {
  const { spec, title } = props;
  const choiceQs = useMemo(() => range(spec.count).filter((q) => !spec.shortAnswers.includes(q)), [spec]);
  const columns = useMemo(() => chunk(choiceQs), [choiceQs]);
  const byQ = useMemo(() => new Map(props.results?.map((r) => [r.q, r])), [props.results]);

  return (
    <div className={`omr${props.compact ? ' omr-compact' : ''}${props.locked ? ' omr-locked' : ''}`}>
      <div className="omr-head">
        <span className="omr-subject">{title ?? spec.name}</span>
        <span className="omr-head-label">답 란</span>
      </div>
      <div className="omr-cols">
        {columns.map((col, ci) => (
          <div className="omr-col" key={ci}>
            <div className="omr-col-head" aria-hidden="true">
              <span>문번</span>
              <span>답 란</span>
            </div>
            {col.map((q) => (
              <ChoiceRow key={q} q={q} {...props} result={byQ.get(q)} />
            ))}
          </div>
        ))}
      </div>
      {spec.shortAnswers.length > 0 && (
        <div className="omr-shorts">
          <div className="omr-shorts-label">단답형</div>
          <div className="omr-short-grid">
            {spec.shortAnswers.map((q) => (
              <ShortBlock key={q} q={q} {...props} result={byQ.get(q)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

function ChoiceRow({ q, answers, flags, locked, current, taping, onPick, onFlag, onFocusQ, result, spec }: OmrProps & { q: number; result?: QuestionResult }) {
  const v = answers[q] ?? null;
  const section = spec.sections.find((s) => s.from === q);
  return (
    <>
      {section && q !== 1 && <div className="omr-section">{section.label}</div>}
      <div
        className={`omr-row${current === q ? ' is-current' : ''}${q % 5 === 0 ? ' is-fifth' : ''}${taping === q ? ' is-taping' : ''}`}
        onClick={() => onFocusQ?.(q)}
      >
        <i className="omr-timing" aria-hidden="true" />
        <span className={`omr-num${result ? ` v-${result.verdict}` : ''}`}>
          {q}
          {result && <GradeMark verdict={result.verdict} />}
        </span>
        <span className="omr-bubbles" role="radiogroup" aria-label={`${q}번`}>
          {CHOICES.map((c) => {
            const marked = v === c;
            const isKey = result?.key === c && result.verdict !== 'correct' && result.verdict !== 'unknown';
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={marked}
                aria-label={`${q}번 ${c}`}
                className={`bubble${marked ? ' is-marked' : ''}${isKey ? ' is-key' : ''}`}
                disabled={locked || !onPick}
                onClick={(e) => {
                  e.stopPropagation();
                  onFocusQ?.(q);
                  onPick?.(q, marked ? null : c);
                }}
              >
                <span>{c}</span>
              </button>
            );
          })}
        </span>
        {onFlag ? (
          <button
            type="button"
            className={`omr-flag${flags?.[q] ? ' is-on' : ''}`}
            aria-pressed={!!flags?.[q]}
            aria-label={`${q}번 확신 없음 표시`}
            title="확신 없음"
            disabled={locked}
            onClick={(e) => {
              e.stopPropagation();
              onFlag(q);
            }}
          >
            ?
          </button>
        ) : (
          flags?.[q] && <span className="omr-flag is-on is-static">?</span>
        )}
      </div>
    </>
  );
}

function ShortBlock({ q, answers, locked, current, taping, onPick, onFocusQ, result, flags, onFlag }: OmrProps & { q: number; result?: QuestionResult }) {
  const raw = (answers[q] ?? '___').padStart(3, '_').slice(-3);
  const digits = raw.split('');
  const set = (pos: number, d: string) => {
    const next = [...digits];
    next[pos] = next[pos] === d ? '_' : d;
    const joined = next.join('');
    onFocusQ?.(q);
    onPick?.(q, joined === '___' ? null : joined);
  };
  return (
    <div className={`omr-short${current === q ? ' is-current' : ''}${taping === q ? ' is-taping' : ''}`} onClick={() => onFocusQ?.(q)}>
      <div className={`omr-short-num${result ? ` v-${result.verdict}` : ''}`}>
        {q}
        {result && <GradeMark verdict={result.verdict} />}
        {onFlag ? (
          <button
            type="button"
            className={`omr-flag${flags?.[q] ? ' is-on' : ''}`}
            aria-pressed={!!flags?.[q]}
            aria-label={`${q}번 확신 없음 표시`}
            disabled={locked}
            onClick={(e) => {
              e.stopPropagation();
              onFlag(q);
            }}
          >
            ?
          </button>
        ) : (
          flags?.[q] && <span className="omr-flag is-on is-static">?</span>
        )}
      </div>
      <div className="omr-short-boxes" aria-hidden="true">
        {digits.map((d, i) => (
          <span key={i}>{d === '_' ? '' : d}</span>
        ))}
      </div>
      <div className="omr-short-labels" aria-hidden="true">
        <span>백</span>
        <span>십</span>
        <span>일</span>
      </div>
      <div className="omr-short-cols">
        {[0, 1, 2].map((pos) => (
          <div key={pos} className="omr-short-col" role="radiogroup" aria-label={`${q}번 ${['백', '십', '일'][pos]}의 자리`}>
            {DIGITS.map((d) => {
              const marked = digits[pos] === d;
              const keyDigits = result?.key ? result.key.padStart(3, '_').slice(-3) : null;
              const isKey = !!keyDigits && result!.verdict !== 'correct' && result!.verdict !== 'unknown' && keyDigits[pos] === d;
              return (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={marked}
                  aria-label={`${q}번 ${['백', '십', '일'][pos]}의 자리 ${d}`}
                  className={`bubble bubble-sm${marked ? ' is-marked' : ''}${isKey ? ' is-key' : ''}`}
                  disabled={locked || !onPick}
                  onClick={(e) => {
                    e.stopPropagation();
                    set(pos, d);
                  }}
                >
                  <span>{d}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function GradeMark({ verdict }: { verdict: QuestionResult['verdict'] }) {
  if (verdict === 'correct')
    return (
      <svg className="grade-mark" viewBox="0 0 40 40" aria-label="정답">
        <path d="M20 5 C 33 4, 37 14, 35 22 C 33 32, 22 36, 14 33 C 5 30, 3 20, 7 12 C 10 7, 16 5, 23 6" />
      </svg>
    );
  if (verdict === 'wrong' || verdict === 'blank')
    return (
      <svg className="grade-mark" viewBox="0 0 40 40" aria-label={verdict === 'blank' ? '미기입' : '오답'}>
        <path d="M30 4 L 9 36" />
      </svg>
    );
  return null;
}

function range(n: number) {
  return Array.from({ length: n }, (_, i) => i + 1);
}

function chunk(qs: number[]) {
  if (!qs.length) return [];
  const cols = Math.ceil(qs.length / 15);
  const per = Math.ceil(qs.length / cols);
  const out: number[][] = [];
  for (let i = 0; i < qs.length; i += per) out.push(qs.slice(i, i + per));
  return out;
}
