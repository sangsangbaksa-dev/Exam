import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audio, LEVEL_LABELS, type NoiseLevel } from '../../audio/engine';
import { useLibrary } from '../../app/library';
import { go } from '../../app/router';
import { useSession, type ActiveSession } from '../../app/session';
import { useSettings } from '../../app/settings';
import { Clock } from '../../components/Clock';
import { Omr } from '../../components/Omr';
import { PaperViewer } from '../../components/PaperViewer';
import { ask, dismissAsk, Seg, toast } from '../../components/ui';
import { blockStart, fmtClockSec, fmtDuration } from '../../engine/schedule';
import type { ExamSlot, SheetState } from '../../engine/types';
import { now } from '../../lib/clock';
import { useExamLoop, type Live } from './useExamLoop';

const TAPE_MS = 1600;

export function ExamRoom() {
  const session = useSession((s) => s.session)!;
  const live = useExamLoop(session);
  const { pos, elapsed } = live;

  if (session.ended || pos.done) return <EndScreen session={session} />;
  if (elapsed < 0) return <WaitingScreen session={session} live={live} />;
  if (pos.block?.kind === 'break') return <BreakScreen session={session} live={live} />;

  const slot = session.plan.slots.find((s) => s.key === pos.block?.slot)!;
  return <Hall key={slot.key} session={session} live={live} slot={slot} />;
}

// ───────────────────────── 시험 중 ─────────────────────────

function Hall({ session, live, slot }: { session: ActiveSession; live: Live; slot: ExamSlot }) {
  const { pos } = live;
  const block = pos.block!;
  const isPrep = block.kind === 'prep';
  const sheet = session.sheets[slot.key];
  const settings = useSettings();
  const set = useLibrary((s) => s.sets.find((x) => x.id === slot.setId));
  const hasPaper = !!set?.paperFileIds.length;
  const [current, setCurrent] = useState<number | null>(1);
  const [taping, setTaping] = useState<number | null>(null);
  const [tab, setTab] = useState<'paper' | 'omr'>(hasPaper ? 'paper' : 'omr');
  const [showNoise, setShowNoise] = useState(false);
  const [lapEdit, setLapEdit] = useState<number | null>(null);
  const paused = session.pausedAt != null;
  const locked = isPrep || sheet.locked || paused;
  const spec = slot.spec;

  const examIdx = session.plan.blocks.findIndex((b) => b.kind === 'exam' && b.slot === slot.key);
  const examBlock = session.plan.blocks[examIdx];
  const clockSec = settings.clockMode === 'exam' ? pos.clockSec : realClockSec(live.t);
  const arc =
    settings.clockMode === 'exam'
      ? { from: examBlock.clockStartSec, to: examBlock.clockStartSec + examBlock.durationSec, now: pos.clockSec }
      : (() => {
          const startReal = realClockSec(live.t) - (live.elapsed - blockStart(session.plan, examIdx));
          return { from: startReal, to: startReal + examBlock.durationSec, now: realClockSec(live.t) };
        })();
  const examRemaining = isPrep ? examBlock.durationSec : pos.remaining;

  const pick = useCallback(
    (q: number, v: string | null) => {
      const st = useSession.getState();
      const prev = st.session?.sheets[slot.key]?.answers[q] ?? null;
      if (taping === q) return;
      if (session.strict && prev != null && needsTape(prev, v)) {
        setTaping(q);
        window.setTimeout(() => {
          useSession.getState().mark(slot.key, q, v, now(), true);
          setTaping(null);
        }, TAPE_MS);
        return;
      }
      st.mark(slot.key, q, v, now());
    },
    [session.strict, slot.key, taping],
  );

  const flag = useCallback((q: number) => useSession.getState().flag(slot.key, q), [slot.key]);

  const lap = () => {
    if (locked) return;
    const n = sheet.laps.length;
    useSession.getState().lap(slot.key, `구간 ${n + 1}`, now());
    setLapEdit(n);
  };

  const submit = async () => {
    const blank = spec.count - Object.keys(sheet.answers).filter((k) => !String(sheet.answers[Number(k)]).includes('_')).length;
    const ok = await ask({
      title: '답안지를 제출할까요?',
      body: (
        <>
          남은 시간 {fmtDuration(pos.remaining)}.{blank > 0 ? ` 아직 ${blank}문항을 마킹하지 않았습니다.` : ' 모든 문항을 마킹했습니다.'} 제출하면 더 고칠 수 없습니다.
        </>
      ),
      ok: '제출',
      danger: true,
    });
    if (ok) useSession.getState().submit(slot.key, now());
  };

  const quit = async () => {
    const r = await ask({
      title: '시험을 그만둘까요?',
      body: '지금까지 마킹한 답안을 기록으로 남길 수 있습니다. 끝난 교시의 답안은 이미 저장되어 있습니다.',
      ok: '답안 저장하고 나가기',
      extra: { label: '저장하지 않고 나가기', value: 'discard' },
      danger: true,
    });
    if (!r) return;
    await useSession.getState().abandon(r === 'ok', now());
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    go(r === 'ok' ? `/records/${slot.attemptId}` : '/');
  };

  // 시간이 끝나 화면이 바뀌면 열린 확인 창을 닫는다
  useEffect(() => () => dismissAsk(), []);

  // 키보드 마킹
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (locked) return;
      const q = current ?? 1;
      const isShortQ = spec.shortAnswers.includes(q);
      if (/^[0-9]$/.test(e.key)) {
        if (isShortQ) {
          const prev = (sheet.answers[q] ?? '').replace(/_/g, '');
          const next = (prev + e.key).slice(-3).padStart(3, '_');
          pick(q, next);
        } else if (/^[1-5]$/.test(e.key)) {
          pick(q, sheet.answers[q] === e.key ? null : e.key);
          if (sheet.answers[q] !== e.key) setCurrent(Math.min(spec.count, q + 1));
        }
        e.preventDefault();
      } else if (e.key === 'Backspace' && isShortQ) {
        const prev = (sheet.answers[q] ?? '').replace(/_/g, '');
        pick(q, prev.length > 1 ? prev.slice(0, -1).padStart(3, '_') : null);
        e.preventDefault();
      } else if (e.key === 'ArrowDown' || e.key === 'j') {
        setCurrent(Math.min(spec.count, q + 1));
        e.preventDefault();
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        setCurrent(Math.max(1, q - 1));
        e.preventDefault();
      } else if (e.key === '?' || e.key === '/') {
        flag(q);
        e.preventDefault();
      } else if (e.key === 'l' || e.key === 'L') {
        lap();
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const marked = Object.values(sheet.answers).filter((v) => !String(v).includes('_')).length;
  const lastTen = !isPrep && pos.remaining <= 600;

  return (
    <div className={`hall${hasPaper ? ' has-paper' : ' no-paper'} tab-${tab}`}>
      <header className="board">
        <div className="board-title">
          <span className="board-period">{spec.period ? `${spec.period}교시` : '연습'}</span>
          <strong>{spec.name}</strong>
          {session.strict && <span className="board-badge">실전 규칙</span>}
        </div>
        <div className={`board-time${lastTen ? ' is-warn' : ''}`} aria-live="off">
          {isPrep ? (
            <>
              <span className="board-time-label">{pos.remaining > 300 ? '예비령' : '준비령'} · 본령까지</span>
              <span className="board-time-num">{fmtDuration(pos.remaining)}</span>
            </>
          ) : settings.hideDigits ? (
            <span className="board-time-label">시계를 보고 시간을 재세요</span>
          ) : (
            <>
              <span className="board-time-label">남은 시간</span>
              <span className="board-time-num">{fmtDuration(examRemaining)}</span>
            </>
          )}
        </div>
        <div className="board-actions">
          <div className="noise-pop">
            <button className="board-btn" onClick={() => setShowNoise((v) => !v)} aria-expanded={showNoise}>
              소음 · {LEVEL_LABELS[settings.noiseLevel]}
            </button>
            {showNoise && <NoisePanel onClose={() => setShowNoise(false)} />}
          </div>
          {!isPrep && !sheet.locked && (
            <button className="board-btn" onClick={lap} title="랩 기록 (L)" disabled={paused}>
              랩
            </button>
          )}
          {!session.strict && (
            <button
              className="board-btn"
              onClick={() => (paused ? useSession.getState().resume(now()) : useSession.getState().pause(now()))}
            >
              {paused ? '계속' : '일시정지'}
            </button>
          )}
          {isPrep ? (
            <button className="board-btn board-btn-strong" onClick={() => useSession.getState().skip(now())}>
              바로 시작
            </button>
          ) : (
            !sheet.locked && (
              <button className="board-btn board-btn-strong" onClick={() => void submit()} disabled={paused}>
                답안 제출
              </button>
            )
          )}
          <button className="board-btn board-btn-quiet" onClick={() => void quit()} aria-label="시험 그만두기">
            나가기
          </button>
        </div>
      </header>

      {hasPaper && (
        <div className="hall-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'paper'} onClick={() => setTab('paper')}>
            문제지
          </button>
          <button role="tab" aria-selected={tab === 'omr'} onClick={() => setTab('omr')}>
            답안지 <span className="muted">{marked}/{spec.count}</span>
          </button>
        </div>
      )}

      <div className="hall-body">
        {hasPaper && (
          <div className="hall-paper">
            <PaperViewer
              fileIds={set!.paperFileIds}
              inkId={slot.attemptId}
              readOnly={sheet.locked}
              cover={isPrep ? <PrepCover remaining={pos.remaining} name={spec.name} /> : paused ? <PausedCover /> : undefined}
            />
          </div>
        )}
        <aside className="hall-side">
          <div className="hall-clock">
            <Clock sec={clockSec} arc={arc} size={hasPaper ? 148 : 200} />
            <div className="hall-clock-meta">
              <span className="tiny muted">{settings.clockMode === 'exam' ? '수능 시각' : '현재 시각'}</span>
              <strong>{fmtClockSec(clockSec)}</strong>
              <span className="tiny muted">
                종료 {fmtClockSec(arc.to)} · 마킹 {marked}/{spec.count}
              </span>
              {sheet.leaves.length > 0 && <span className="tiny warn">화면 이탈 {sheet.leaves.length}회</span>}
            </div>
          </div>
          {!hasPaper && isPrep && <PrepCover remaining={pos.remaining} name={spec.name} compact />}
          {paused && !hasPaper && <PausedCover />}
          <div className="hall-omr">
            <Omr
              spec={spec}
              answers={sheet.answers}
              flags={sheet.flags}
              locked={locked}
              current={current}
              taping={taping}
              onPick={pick}
              onFlag={flag}
              onFocusQ={setCurrent}
              title={spec.name}
            />
            {sheet.locked && <p className="hall-locked">답안지를 제출했습니다. 종료령까지 기다리거나 나가기를 누르세요.</p>}
          </div>
          {sheet.laps.length > 0 && <LapList sheet={sheet} slotKey={slot.key} subjectId={spec.id} edit={lapEdit} setEdit={setLapEdit} />}
          <p className="hall-help tiny muted">
            키보드: 1–5 마킹 · ↑↓ 문항 이동 · ? 확신 없음 · L 랩
            {session.strict ? ' · 마킹한 답을 바꾸면 수정테이프를 씁니다' : ''}
          </p>
        </aside>
      </div>
    </div>
  );
}

function needsTape(prev: string, next: string | null) {
  if (next == null) return true;
  if (prev.length === 3 && next.length === 3 && (prev.includes('_') || next.includes('_') || /^\d{3}$/.test(prev))) {
    // 단답형: 이미 칠한 자리를 바꾸거나 지울 때만
    for (let i = 0; i < 3; i++) if (prev[i] !== '_' && prev[i] !== next[i]) return true;
    return false;
  }
  return prev !== next;
}

function realClockSec(t: number) {
  const d = new Date(t);
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
}

const LAP_PRESETS: Record<string, string[]> = {
  korean: ['독서', '문학', '화법과 언어', '독서와 작문', '화법과 작문', '언어와 매체', '검토', '마킹'],
  math: ['객관식 앞', '객관식 뒤', '단답형', '킬러 문항', '검토', '마킹'],
  english: ['듣기', '빈칸', '순서·삽입', '장문', '검토', '마킹'],
  history: ['풀이', '검토', '마킹'],
};

function LapList({ sheet, slotKey, subjectId, edit, setEdit }: { sheet: SheetState; slotKey: string; subjectId: string; edit: number | null; setEdit: (n: number | null) => void }) {
  const presets = LAP_PRESETS[subjectId] ?? ['풀이', '검토', '마킹'];
  return (
    <div className="laps">
      <h3 className="laps-title">랩</h3>
      <ol>
        {sheet.laps.map((l, i) => {
          const prev = i === 0 ? 0 : sheet.laps[i - 1].t;
          return (
            <li key={i}>
              <button className="laps-label" onClick={() => setEdit(edit === i ? null : i)}>
                {l.label}
              </button>
              <span className="laps-split">+{fmtDuration(l.t - prev)}</span>
              <span className="laps-at muted">{fmtDuration(l.t)}</span>
              {edit === i && (
                <div className="laps-presets">
                  {presets.map((p) => (
                    <button
                      key={p}
                      className="chip"
                      onClick={() => {
                        useSession.getState().renameLap(slotKey, i, p);
                        setEdit(null);
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function NoisePanel({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('.noise-pop')) onClose();
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [onClose]);
  return (
    <div className="noise-panel" ref={ref}>
      <Seg
        label="소음 강도"
        value={s.noiseLevel}
        onChange={(v: NoiseLevel) => s.set({ noiseLevel: v })}
        options={(Object.keys(LEVEL_LABELS) as NoiseLevel[]).map((k) => ({ value: k, label: LEVEL_LABELS[k] }))}
      />
      {(['room', 'noise', 'bell'] as const).map((k) => (
        <label key={k} className="field">
          <span>{k === 'room' ? '백색소음' : k === 'noise' ? '주변 소음' : '타종·방송'}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volumes[k]}
            onChange={(e) => s.set({ volumes: { ...s.volumes, [k]: Number(e.target.value) } })}
          />
        </label>
      ))}
      <label className="check">
        <input type="checkbox" checked={s.roomTone} onChange={(e) => s.set({ roomTone: e.target.checked })} />
        <span>백색소음 켜기</span>
      </label>
      <button className="btn btn-sm" onClick={() => audio.playRandom()}>
        아무 소음 하나 들어보기
      </button>
    </div>
  );
}

function PrepCover({ remaining, name, compact }: { remaining: number; name: string; compact?: boolean }) {
  const junbi = remaining <= 300;
  return (
    <div className={`prep-cover${compact ? ' is-compact' : ''}`}>
      <p className="prep-step">{junbi ? '준비령 · 문제지 배부' : '예비령 · 답안지 배부'}</p>
      <h2>{name} 영역</h2>
      <p>{junbi ? '시험 시작 전까지 문제지를 넘기지 마십시오.' : '답안지의 과목과 문항 수를 확인하십시오. 곧 문제지를 나눠 드립니다.'}</p>
      <p className="prep-count">본령까지 {fmtDuration(remaining)}</p>
    </div>
  );
}

function PausedCover() {
  return (
    <div className="prep-cover">
      <p className="prep-step">일시정지</p>
      <h2>시간이 멈췄습니다</h2>
      <p>일시정지 중에는 문제지와 답안지를 가립니다.</p>
      <button className="btn btn-primary" onClick={() => useSession.getState().resume(now())}>
        계속하기
      </button>
    </div>
  );
}

// ───────────────────────── 대기·쉬는 시간·종료 ─────────────────────────

function WaitingScreen({ session, live }: { session: ActiveSession; live: Live }) {
  const first = session.plan.blocks[0];
  return (
    <div className="lounge">
      <div className="lounge-inner">
        <p className="lounge-kicker">입실 완료</p>
        <Clock sec={realClockSec(live.t)} size={220} dark />
        <h1>{fmtClockSec(first.clockStartSec)}에 시작합니다</h1>
        <p className="lounge-count">{fmtDuration(-live.elapsed)} 남음</p>
        <p className="lounge-note">
          실제 수능과 같은 시각에 맞춰 대기 중입니다. 화면을 켜 둔 채로 기다리거나, 지금 시작할 수 있습니다.
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn btn-lg lounge-btn" onClick={() => useSession.getState().skip(now())}>
            지금 시작
          </button>
          <button
            className="btn btn-lg btn-ghost lounge-ghost"
            onClick={async () => {
              const r = await ask({ title: '입실을 취소할까요?', ok: '취소하고 나가기', cancel: '계속 대기', danger: true });
              if (r) {
                await useSession.getState().abandon(false, now());
                go('/');
              }
            }}
          >
            나가기
          </button>
        </div>
      </div>
    </div>
  );
}

function BreakScreen({ session, live }: { session: ActiveSession; live: Live }) {
  const { pos } = live;
  const next = session.plan.blocks.slice(pos.index + 1).find((b) => b.kind === 'exam');
  const nextSlot = session.plan.slots.find((s) => s.key === next?.slot);
  const done = session.plan.slots.filter((s) => session.finalized.includes(s.key));
  const settings = useSettings();
  return (
    <div className="lounge">
      <div className="lounge-inner">
        <p className="lounge-kicker">{pos.block!.label}</p>
        <Clock
          sec={settings.clockMode === 'exam' ? pos.clockSec : realClockSec(live.t)}
          size={220}
          dark
        />
        <h1>{fmtDuration(pos.remaining)}</h1>
        {nextSlot && next && (
          <p className="lounge-next">
            다음은 {nextSlot.spec.period}교시 {nextSlot.spec.name} · {fmtClockSec(next.clockStartSec)} 시작
            {session.plan.blocks[pos.index + 1]?.kind === 'prep' ? ' (10분 전 예비령)' : ''}
          </p>
        )}
        <ul className="lounge-done">
          {done.map((s) => {
            const sh = session.sheets[s.key];
            const n = Object.values(sh.answers).filter((v) => !String(v).includes('_')).length;
            return (
              <li key={s.key}>
                {s.spec.name} 답안지 제출 · {n}/{s.spec.count}문항 마킹
              </li>
            );
          })}
        </ul>
        <p className="lounge-note">채점은 모든 교시가 끝난 뒤에 합니다. 실제 수능처럼 지난 과목은 잊고 다음 과목을 준비하세요.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn btn-lg lounge-btn" onClick={() => useSession.getState().skip(now())}>
            쉬는 시간 건너뛰기
          </button>
          <button
            className="btn btn-lg btn-ghost lounge-ghost"
            onClick={async () => {
              const r = await ask({ title: '여기서 그만둘까요?', body: '끝난 교시의 답안은 저장되어 있습니다.', ok: '그만두기', danger: true });
              if (r) {
                await useSession.getState().abandon(true, now());
                go('/records');
              }
            }}
          >
            그만두기
          </button>
        </div>
      </div>
    </div>
  );
}

function EndScreen({ session }: { session: ActiveSession }) {
  const attempts = useLibrary((s) => s.attempts);
  const saved = session.plan.slots.filter((s) => attempts.some((a) => a.id === s.attemptId));
  useEffect(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);
  const open = (path: string) => {
    useSession.getState().close();
    go(path);
  };
  useEffect(() => {
    if (saved.length === session.plan.slots.length) toast('답안지를 모두 걷었습니다.');
  }, [saved.length, session.plan.slots.length]);
  return (
    <div className="lounge">
      <div className="lounge-inner">
        <p className="lounge-kicker">시험 종료</p>
        <h1>수고하셨습니다</h1>
        <p className="lounge-note">답안지를 걷었습니다. 정답을 입력하면 바로 채점하고, 바꾼 답과 시간 흐름까지 분석해 드립니다.</p>
        <ul className="end-list">
          {session.plan.slots.map((s) => {
            const ready = saved.includes(s);
            return (
              <li key={s.key}>
                <span>
                  {s.spec.period ? `${s.spec.period}교시 ` : ''}
                  {s.spec.name}
                </span>
                <button className="btn" disabled={!ready} onClick={() => open(`/records/${s.attemptId}`)}>
                  {ready ? '채점하기' : '저장 중…'}
                </button>
              </li>
            );
          })}
        </ul>
        <button className="btn btn-ghost lounge-ghost" onClick={() => open('/')}>
          로비로
        </button>
      </div>
    </div>
  );
}

export function useMarkedCount(sheet: SheetState) {
  return useMemo(() => Object.values(sheet.answers).filter((v) => !String(v).includes('_')).length, [sheet.answers]);
}
