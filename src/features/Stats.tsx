import { useMemo } from 'react';
import { gradeOf, useLibrary } from '../app/library';
import { HBars, ScoreTrend } from '../components/Charts';
import { fmtMinutes } from '../engine/schedule';
import { SUBJECT_TONE } from '../engine/subjects';
import type { Cause, SubjectId } from '../engine/types';
import { CAUSE_LABELS, fmtDate, fmtScore, SubjectDot } from './common';

export function Stats() {
  const { attempts, sets, notes } = useLibrary();

  const data = useMemo(() => {
    const graded = attempts.map((a) => ({ a, g: gradeOf(a, sets) }));
    const bySubject = new Map<SubjectId, typeof graded>();
    for (const x of [...graded].reverse()) bySubject.set(x.a.subjectId, [...(bySubject.get(x.a.subjectId) ?? []), x]);
    const keyed = graded.filter((x) => x.g.hasKey);
    const changed = keyed.reduce(
      (acc, x) => {
        acc.toWrong += x.g.changedToWrong.length;
        acc.toRight += x.g.changedToRight.length;
        acc.guessR += x.g.guessedRight.length;
        acc.guessW += x.g.guessedWrong.length;
        return acc;
      },
      { toWrong: 0, toRight: 0, guessR: 0, guessW: 0 },
    );
    const causes = (Object.keys(CAUSE_LABELS) as Cause[]).map((c) => ({ label: CAUSE_LABELS[c], value: notes.filter((n) => n.cause === c).length })).filter((r) => r.value);
    const leaves = attempts.reduce((a, x) => a + x.leaves.length, 0);
    const tapes = attempts.reduce((a, x) => a + x.tapeCount, 0);
    return { bySubject, changed, causes, leaves, tapes };
  }, [attempts, sets, notes]);

  if (!attempts.length) {
    return (
      <div className="page page-narrow">
        <h1>통계</h1>
        <div className="empty">
          <p>응시 기록이 쌓이면 과목별 점수 흐름과 습관을 보여 드립니다.</p>
          <a className="btn btn-primary" href="#/">
            첫 시험 보러 가기
          </a>
        </div>
      </div>
    );
  }

  const total = attempts.reduce((a, x) => a + x.usedSec, 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>통계</h1>
          <p>이 기기에 저장된 기록으로 계산합니다.</p>
        </div>
      </div>

      <dl className="stat-row">
        <div>
          <dt>응시 횟수</dt>
          <dd>{attempts.length}회</dd>
        </div>
        <div>
          <dt>총 응시 시간</dt>
          <dd>{fmtMinutes(total)}</dd>
        </div>
        <div>
          <dt>바꿔서 틀린 문항</dt>
          <dd>
            {data.changed.toWrong}개 <small>/ 바꿔서 맞힘 {data.changed.toRight}개</small>
          </dd>
        </div>
        <div>
          <dt>확신 없던 문항 정답률</dt>
          <dd>
            {data.changed.guessR + data.changed.guessW ? `${Math.round((data.changed.guessR / (data.changed.guessR + data.changed.guessW)) * 100)}%` : '–'}
          </dd>
        </div>
      </dl>

      <section className="section">
        <h2>과목별 점수 흐름</h2>
        <div className="trend-grid">
          {[...data.bySubject.entries()].map(([id, list]) => {
            const scored = list.filter((x) => x.g.score != null);
            const spec = list[list.length - 1].a.spec;
            const scores = scored.map((x) => x.g.score!);
            const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
            const recent = scores.slice(-3);
            return (
              <article key={id} className="panel trend">
                <header className="row row-between">
                  <h3 className="h-sm row">
                    <SubjectDot id={id} />
                    {spec.name}
                  </h3>
                  <span className="tiny muted">
                    {list.length}회 · {fmtMinutes(list.reduce((a, x) => a + x.a.usedSec, 0))}
                  </span>
                </header>
                {scored.length ? (
                  <>
                    <dl className="trend-facts">
                      <div>
                        <dt>평균</dt>
                        <dd>{fmtScore(avg == null ? null : Math.round(avg * 10) / 10)}</dd>
                      </div>
                      <div>
                        <dt>최고</dt>
                        <dd>{fmtScore(Math.max(...scores))}</dd>
                      </div>
                      <div>
                        <dt>최근 3회</dt>
                        <dd>{fmtScore(Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10)}</dd>
                      </div>
                    </dl>
                    <ScoreTrend
                      tone={SUBJECT_TONE[id]}
                      max={spec.maxScore}
                      points={scored.map((x) => ({ at: x.a.createdAt, score: x.g.score!, label: `${fmtDate(x.a.createdAt)} ${x.a.title}` }))}
                    />
                  </>
                ) : (
                  <p className="small muted">채점한 기록이 없습니다.</p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid-2">
        <section className="section panel">
          <h2 className="h-sm">틀린 이유</h2>
          {data.causes.length ? <HBars rows={data.causes.sort((a, b) => b.value - a.value)} unit="문항" /> : <p className="small muted">오답노트에서 틀린 이유를 고르면 여기에 모입니다.</p>}
        </section>
        <section className="section panel">
          <h2 className="h-sm">실전 습관</h2>
          <ul className="facts">
            <li>
              <span>수정테이프 사용</span>
              <strong>{data.tapes}회</strong>
            </li>
            <li>
              <span>시험 중 화면 이탈</span>
              <strong>{data.leaves}회</strong>
            </li>
            <li>
              <span>실전 규칙으로 본 시험</span>
              <strong>
                {attempts.filter((a) => a.strict).length}/{attempts.length}회
              </strong>
            </li>
            <li>
              <span>복습 중인 오답</span>
              <strong>{notes.filter((n) => n.dueAt != null).length}문항</strong>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
