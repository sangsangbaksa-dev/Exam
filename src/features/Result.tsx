import { useEffect, useMemo, useRef, useState } from 'react';
import { gradeOf, newSet, nextDue, useLibrary } from '../app/library';
import { go } from '../app/router';
import { HBars, LapBar, MarkTimeline } from '../components/Charts';
import { Omr } from '../components/Omr';
import { PaperViewer } from '../components/PaperViewer';
import { ask, Dialog, toast } from '../components/ui';
import { lapSegments } from '../engine/grading';
import { fmtDuration, fmtMinutes } from '../engine/schedule';
import type { Attempt, Cause, ExamSet, Note } from '../engine/types';
import { saveFile, uid } from '../lib/db';
import { AnswerKeyEditor } from './AnswerKey';
import { CAUSE_LABELS, fmtDate, fmtScore, SubjectDot } from './common';

export function Result({ id }: { id: string }) {
  const { attempts, sets, notes } = useLibrary();
  const attempt = attempts.find((a) => a.id === id);
  const set = sets.find((s) => s.id === attempt?.setId);
  const [mode, setMode] = useState<'key' | 'manual' | null>(null);
  const [cropFor, setCropFor] = useState<number | null>(null);
  const [showPaper, setShowPaper] = useState(false);

  const grade = useMemo(() => (attempt ? gradeOf(attempt, sets) : null), [attempt, sets]);

  if (!attempt || !grade) {
    return (
      <div className="page">
        <div className="empty">
          <p>기록을 찾을 수 없습니다.</p>
          <a className="btn" href="#/records">
            기록으로
          </a>
        </div>
      </div>
    );
  }

  const spec = attempt.spec;
  const myNotes = notes.filter((n) => n.attemptId === attempt.id);
  const noted = new Set(myNotes.map((n) => n.q));
  const wrongQs = grade.results.filter((r) => r.verdict === 'wrong' || r.verdict === 'blank');
  const suggest = grade.results.filter((r) => (r.verdict === 'wrong' || r.verdict === 'blank' || (r.guessed && r.verdict === 'correct')) && !noted.has(r.q));
  const slow = grade.results.filter((r) => r.spentSec != null).sort((a, b) => b.spentSec! - a.spentSec!).slice(0, 5);
  const segments = lapSegments(attempt.laps, attempt.usedSec);
  const leaveSec = attempt.leaves.reduce((a, l) => a + l.dur, 0);
  const marked = Object.values(attempt.answers).filter((v) => !String(v).includes('_')).length;

  const saveAttempt = (patch: Partial<Attempt>) => useLibrary.getState().saveAttempt({ ...attempt, ...patch });

  const ensureSet = async (): Promise<ExamSet> => {
    if (set) return set;
    const s = newSet(spec, attempt.format, attempt.title);
    await useLibrary.getState().saveSet(s);
    await saveAttempt({ setId: s.id });
    return s;
  };

  const addNotes = async (qs: number[], cause?: Cause) => {
    for (const q of qs) {
      const r = grade.results[q - 1];
      const note: Note = {
        id: uid('n'),
        attemptId: attempt.id,
        setId: attempt.setId,
        subjectId: attempt.subjectId,
        subjectName: spec.name,
        title: attempt.title,
        q,
        mine: r.mine,
        correct: r.key,
        cause: cause ?? (r.guessed ? 'guess' : null),
        memo: '',
        stage: 0,
        dueAt: nextDue(0),
        createdAt: Date.now(),
      };
      await useLibrary.getState().saveNote(note);
    }
    toast(`${qs.length}문항을 오답노트에 넣었습니다. 내일부터 복습 목록에 나옵니다.`);
  };

  return (
    <div className="page result">
      <div className="page-head">
        <div>
          <a href="#/records" className="small muted">
            ← 기록
          </a>
          <h1 style={{ marginTop: '0.5rem' }}>{attempt.title}</h1>
          <p className="row">
            <SubjectDot id={attempt.subjectId} />
            {spec.name} · {fmtDate(attempt.createdAt, true)} · {fmtMinutes(attempt.usedSec)} 사용 / {spec.minutes}분
            {attempt.strict && <span className="chip chip-omr">실전 규칙</span>}
          </p>
        </div>
        <div className="row">
          <a className="btn" href={`#/setup?subject=${attempt.subjectId}${attempt.setId ? `&set=${attempt.setId}` : ''}`}>
            다시 응시
          </a>
        </div>
      </div>

      <section className="scoreboard">
        <div className="score-main">
          <span className="score-label">원점수</span>
          <span className="score-num">
            {grade.score == null ? '–' : fmtScore(grade.score)}
            <small>/{spec.maxScore}</small>
          </span>
          {grade.grade != null && <span className="score-grade">{grade.grade}등급{attempt.manualGrade == null ? ' (추정)' : ''}</span>}
        </div>
        <dl className="score-facts">
          <div>
            <dt>맞힌 문항</dt>
            <dd>{grade.hasKey ? `${grade.correct}개` : '–'}</dd>
          </div>
          <div>
            <dt>틀린 문항</dt>
            <dd>{grade.hasKey ? `${grade.wrong}개` : '–'}</dd>
          </div>
          <div>
            <dt>미기입</dt>
            <dd>{spec.count - marked}개</dd>
          </div>
          <div>
            <dt>남긴 시간</dt>
            <dd>{fmtDuration(Math.max(0, spec.minutes * 60 - attempt.usedSec))}</dd>
          </div>
        </dl>
      </section>

      {!grade.hasKey && attempt.manualScore == null && (
        <section className="panel grade-cta">
          <div>
            <h2 className="h-sm">아직 채점 전입니다</h2>
            <p className="small muted">정답을 입력하면 문항별로 채점하고, 바꾼 답과 시간 흐름을 분석합니다. 점수만 기록해도 됩니다.</p>
          </div>
          <div className="row">
            <button className="btn btn-omr" onClick={() => setMode('key')}>
              정답 입력하고 채점
            </button>
            <button className="btn" onClick={() => setMode('manual')}>
              점수만 기록
            </button>
          </div>
        </section>
      )}

      {mode === 'key' && <KeyDialog attempt={attempt} ensureSet={ensureSet} onClose={() => setMode(null)} />}
      {mode === 'manual' && <ManualDialog attempt={attempt} onClose={() => setMode(null)} />}

      <div className="result-grid">
        <section className="section">
          <div className="section-head">
            <h2>답안지</h2>
            {grade.hasKey && (
              <button className="btn btn-sm btn-ghost" onClick={() => setMode('key')}>
                정답 고치기
              </button>
            )}
          </div>
          <Omr spec={spec} answers={attempt.answers} flags={attempt.flags} results={grade.hasKey ? grade.results : undefined} locked title={spec.name} compact />
          {grade.hasKey && <p className="tiny muted">빨간 동그라미는 정답, 빗금은 오답입니다. 틀린 문항은 정답 칸에 빨간 테두리를 그렸습니다.</p>}
        </section>

        <div className="result-side">
          {grade.hasKey && (
            <section className="section insight">
              <h2>고민의 흔적</h2>
              <InsightRow
                label="바꿔서 틀린 문항"
                tone="bad"
                qs={grade.changedToWrong}
                empty="처음 고른 답이 맞았는데 바꾼 문항은 없습니다."
                hint="처음 답이 정답이었습니다. 확실한 근거 없이 답을 바꾸지 마세요."
              />
              <InsightRow label="바꿔서 맞힌 문항" tone="good" qs={grade.changedToRight} empty="고쳐서 맞힌 문항은 없습니다." />
              <InsightRow
                label="확신 없이 고른 문항"
                tone="neutral"
                qs={[...grade.guessedRight, ...grade.guessedWrong].sort((a, b) => a - b)}
                empty="'?' 표시한 문항이 없습니다."
                hint={
                  grade.guessedRight.length + grade.guessedWrong.length
                    ? `${grade.guessedRight.length + grade.guessedWrong.length}문항 중 ${grade.guessedRight.length}문항을 맞혔습니다. 맞혔어도 근거를 다시 확인하세요.`
                    : undefined
                }
              />
            </section>
          )}
          <section className="section insight">
            <h2>실전 기록</h2>
            <ul className="facts">
              <li>
                <span>수정테이프</span>
                <strong>{attempt.tapeCount}회</strong>
              </li>
              <li>
                <span>화면 이탈</span>
                <strong>{attempt.leaves.length ? `${attempt.leaves.length}회 · ${fmtDuration(leaveSec)}` : '없음'}</strong>
              </li>
              <li>
                <span>답을 바꾼 문항</span>
                <strong>{grade.results.filter((r) => r.changes > 0).length}개</strong>
              </li>
              <li>
                <span>제출</span>
                <strong>{attempt.usedSec < spec.minutes * 60 - 5 ? `${fmtDuration(spec.minutes * 60 - attempt.usedSec)} 남기고` : '종료령에 회수'}</strong>
              </li>
            </ul>
          </section>
        </div>
      </div>

      {attempt.events.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>시간 흐름</h2>
            <span className="small muted">언제 어느 문항을 마킹했는지, 어디서 시간이 샜는지 봅니다.</span>
          </div>
          <MarkTimeline
            events={attempt.events}
            results={grade.results}
            laps={attempt.laps}
            leaves={attempt.leaves}
            durationSec={spec.minutes * 60}
            count={spec.count}
          />
          <div className="grid-2">
            {segments.length > 1 && (
              <div className="panel">
                <h3 className="h-sm">구간별 시간</h3>
                <LapBar segments={segments} total={attempt.usedSec} />
              </div>
            )}
            {slow.length > 0 && (
              <div className="panel">
                <h3 className="h-sm">오래 붙잡은 문항</h3>
                <p className="tiny muted">앞 문항을 마킹한 뒤 이 문항을 처음 마킹하기까지 걸린 시간입니다. 순서대로 마킹했을 때 정확합니다.</p>
                <HBars
                  rows={slow.map((r) => ({
                    label: `${r.q}번${r.verdict === 'wrong' ? ' (오답)' : r.verdict === 'correct' ? '' : ''}`,
                    value: Math.round(r.spentSec! / 6) / 10,
                  }))}
                  unit="분"
                />
              </div>
            )}
          </div>
        </section>
      )}

      {grade.hasKey && (
        <section className="section">
          <div className="section-head">
            <h2>오답노트</h2>
            {suggest.length > 0 && (
              <button className="btn btn-sm btn-primary" onClick={() => void addNotes(suggest.map((r) => r.q))}>
                틀린·확신 없던 {suggest.length}문항 모두 넣기
              </button>
            )}
          </div>
          {wrongQs.length === 0 && !grade.guessedRight.length ? (
            <p className="small muted">틀린 문항이 없습니다.</p>
          ) : (
            <ul className="wrong-list">
              {grade.results
                .filter((r) => r.verdict === 'wrong' || r.verdict === 'blank' || r.guessed)
                .map((r) => {
                  const note = myNotes.find((n) => n.q === r.q);
                  return (
                    <li key={r.q} className={r.verdict === 'correct' ? 'is-lucky' : ''}>
                      <span className="wrong-q">{r.q}번</span>
                      <span className="wrong-ans">
                        내 답 <b>{r.mine ?? '없음'}</b> · 정답 <b className="pen">{r.key}</b>
                        {r.verdict === 'correct' && ' · 찍어서 맞힘'}
                        {r.changes > 0 && ` · ${r.changes}번 바꿈`}
                      </span>
                      {note ? (
                        <a className="chip" href="#/notes">
                          노트에 있음
                        </a>
                      ) : (
                        <span className="row">
                          <button className="btn btn-sm" onClick={() => void addNotes([r.q])}>
                            노트에 넣기
                          </button>
                          {set?.paperFileIds.length ? (
                            <button className="btn btn-sm btn-ghost" onClick={() => setCropFor(r.q)}>
                              문항 잘라 넣기
                            </button>
                          ) : null}
                        </span>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
        </section>
      )}

      <Feedback attempt={attempt} />

      {set?.paperFileIds.length ? (
        <section className="section">
          <div className="section-head">
            <h2>문제지 다시 보기</h2>
            <button className="btn btn-sm" onClick={() => setShowPaper((v) => !v)}>
              {showPaper ? '접기' : '내 필기와 함께 펼치기'}
            </button>
          </div>
          {showPaper && (
            <div className="paper-preview tall">
              <PaperViewer fileIds={set.paperFileIds} inkId={attempt.id} />
            </div>
          )}
        </section>
      ) : null}

      {cropFor != null && set && (
        <Dialog title={`${cropFor}번 문항 잘라 넣기`} onClose={() => setCropFor(null)} wide>
          <p className="small muted">"문항 잘라오기"를 누르고 문제 영역을 끌어서 고르세요. 내 필기도 함께 담깁니다.</p>
          <div className="paper-preview">
            <PaperViewer
              fileIds={set.paperFileIds}
              inkId={attempt.id}
              readOnly
              onCrop={async (blob) => {
                const f = await saveFile(blob, `${attempt.title}-${cropFor}.png`);
                const r = grade.results[cropFor - 1];
                await useLibrary.getState().saveNote({
                  id: uid('n'),
                  attemptId: attempt.id,
                  setId: attempt.setId,
                  subjectId: attempt.subjectId,
                  subjectName: spec.name,
                  title: attempt.title,
                  q: cropFor,
                  mine: r.mine,
                  correct: r.key,
                  cause: r.guessed ? 'guess' : null,
                  memo: '',
                  imageFileId: f.id,
                  stage: 0,
                  dueAt: nextDue(0),
                  createdAt: Date.now(),
                });
                setCropFor(null);
                toast(`${cropFor}번 문항을 그림과 함께 오답노트에 넣었습니다.`);
              }}
            />
          </div>
        </Dialog>
      )}

      <div>
        <button
          className="btn btn-ghost btn-danger"
          onClick={async () => {
            const ok = await ask({ title: '이 기록을 삭제할까요?', body: '답안, 필기, 이 기록에서 만든 오답노트가 함께 지워집니다.', ok: '삭제', danger: true });
            if (!ok) return;
            await useLibrary.getState().deleteAttempt(attempt.id);
            go('/records');
          }}
        >
          기록 삭제
        </button>
      </div>
    </div>
  );
}

function InsightRow({ label, qs, empty, hint, tone }: { label: string; qs: number[]; empty: string; hint?: string; tone: 'good' | 'bad' | 'neutral' }) {
  return (
    <div className={`insight-row t-${tone}`}>
      <div className="row row-between">
        <span className="small">{label}</span>
        <strong>{qs.length}</strong>
      </div>
      {qs.length ? (
        <>
          <div className="row">
            {qs.map((q) => (
              <span key={q} className="chip">
                {q}번
              </span>
            ))}
          </div>
          {hint && <p className="tiny muted">{hint}</p>}
        </>
      ) : (
        <p className="tiny muted">{empty}</p>
      )}
    </div>
  );
}

function KeyDialog({ attempt, ensureSet, onClose }: { attempt: Attempt; ensureSet: () => Promise<ExamSet>; onClose: () => void }) {
  const [draft, setDraft] = useState<ExamSet | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    void ensureSet().then((s) => setDraft({ ...s, count: s.count || attempt.spec.count, shortAnswers: s.shortAnswers }));
  }, []);
  const update = (next: ExamSet) => {
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void useLibrary.getState().saveSet(next), 250);
  };
  return (
    <Dialog
      title="정답 입력"
      onClose={() => {
        if (draft) void useLibrary.getState().saveSet(draft);
        onClose();
      }}
      wide
    >
      {draft ? <AnswerKeyEditor set={draft} spec={attempt.spec} onChange={update} /> : <p className="muted">준비 중…</p>}
      <p className="tiny muted">입력한 정답은 시험지 보관함의 "{draft?.title}"에 저장되어, 같은 시험지로 다시 응시하면 바로 채점됩니다.</p>
      <div className="dialog-actions">
        <button
          className="btn btn-primary"
          onClick={() => {
            if (draft) void useLibrary.getState().saveSet(draft);
            onClose();
          }}
        >
          채점하기
        </button>
      </div>
    </Dialog>
  );
}

function ManualDialog({ attempt, onClose }: { attempt: Attempt; onClose: () => void }) {
  const [score, setScore] = useState(attempt.manualScore?.toString() ?? '');
  const [grade, setGrade] = useState(attempt.manualGrade?.toString() ?? '');
  const save = async () => {
    const s = parseFloat(score);
    const g = parseInt(grade, 10);
    await useLibrary.getState().saveAttempt({
      ...attempt,
      manualScore: Number.isFinite(s) ? Math.min(attempt.spec.maxScore, Math.max(0, s)) : undefined,
      manualGrade: Number.isFinite(g) && g >= 1 && g <= 9 ? g : undefined,
    });
    onClose();
  };
  return (
    <Dialog title="점수 기록" onClose={onClose}>
      <div className="grid-2">
        <label className="field">
          <span>원점수 (만점 {attempt.spec.maxScore})</span>
          <input className="input" inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span>등급 (선택)</span>
          <input className="input" inputMode="numeric" value={grade} onChange={(e) => setGrade(e.target.value)} />
        </label>
      </div>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>
          취소
        </button>
        <button className="btn btn-primary" onClick={() => void save()}>
          기록
        </button>
      </div>
    </Dialog>
  );
}

function Feedback({ attempt }: { attempt: Attempt }) {
  const [text, setText] = useState(attempt.feedback);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => setText(attempt.feedback), [attempt.id]);
  return (
    <section className="section">
      <h2>시험 후 피드백</h2>
      <textarea
        className="textarea"
        value={text}
        placeholder="시간 배분은 어땠는지, 어떤 지문에서 흔들렸는지, 다음 시험에서 바꿀 점을 적어 두세요."
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            const fresh = useLibrary.getState().attempts.find((a) => a.id === attempt.id);
            if (fresh) void useLibrary.getState().saveAttempt({ ...fresh, feedback: v });
          }, 500);
        }}
      />
    </section>
  );
}

export const CAUSES = Object.keys(CAUSE_LABELS) as Cause[];
