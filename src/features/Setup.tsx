import { useMemo, useRef, useState } from 'react';
import { audio, LEVEL_LABELS, type NoiseLevel } from '../audio/engine';
import { newSet, useLibrary } from '../app/library';
import { go } from '../app/router';
import { useSession } from '../app/session';
import { useSettings } from '../app/settings';
import { buildPlan, fmtMinutes, totalSec } from '../engine/schedule';
import { FORMATS, formatClock, subjectsFor } from '../engine/subjects';
import type { ExamSet, SubjectId, SubjectOverride, SubjectSpec } from '../engine/types';
import { now } from '../lib/clock';
import { saveFile, uid } from '../lib/db';
import { Seg, toast } from '../components/ui';
import { specFor, SubjectDot } from './common';

export function Setup({ query }: { query: URLSearchParams }) {
  const full = query.get('mode') === 'full';
  const settings = useSettings();
  const { format, names } = settings;
  const sets = useLibrary((s) => s.sets);
  const subjectId = (query.get('subject') as SubjectId) || 'korean';

  const [override, setOverride] = useState<SubjectOverride>(() => (subjectId === 'custom' ? { name: '하프 모의고사', minutes: 50, count: 20 } : {}));
  const [shortText, setShortText] = useState('');
  const [setId, setSetId] = useState<string>(query.get('set') ?? '');
  const [strict, setStrict] = useState(settings.strict);
  const [withPrep, setWithPrep] = useState(settings.withPrep);
  const [startMode, setStartMode] = useState<'now' | 'sync'>('now');
  const [include, setInclude] = useState<Record<string, boolean>>({ language2: false });
  const [fullSets, setFullSets] = useState<Record<string, string>>({});

  const chosenSet = sets.find((s) => s.id === setId);
  const spec: SubjectSpec = useMemo(() => {
    const o: SubjectOverride = { ...override };
    if (subjectId === 'custom' && shortText.trim()) o.shortAnswers = parseNumbers(shortText);
    if (chosenSet) {
      o.count = chosenSet.count;
      o.shortAnswers = chosenSet.shortAnswers;
    }
    return specFor(format, subjectId, names, o);
  }, [format, subjectId, names, override, shortText, chosenSet]);

  const fullSpecs = useMemo(
    () =>
      subjectsFor(format)
        .filter((s) => include[s.id] !== false)
        .map((s) => {
          const set = sets.find((x) => x.id === fullSets[s.id]);
          return specFor(format, s.id, names, set ? { count: set.count, shortAnswers: set.shortAnswers } : {});
        }),
    [format, include, names, sets, fullSets],
  );

  const plan = useMemo(() => {
    const exams = full ? fullSpecs.map((s) => ({ spec: s, setId: fullSets[s.id] || undefined, attemptId: '' })) : [{ spec, setId: setId || undefined, attemptId: '' }];
    return buildPlan({ format, mode: full ? 'full' : 'single', withPrep, exams });
  }, [full, fullSpecs, fullSets, spec, setId, withPrep, format]);

  const firstClock = plan.blocks[0]?.clockStartSec ?? 0;
  const syncAt = useMemo(() => {
    const d = new Date(now());
    d.setHours(0, 0, 0, 0);
    return d.getTime() + firstClock * 1000;
  }, [firstClock]);
  const syncPossible = syncAt > now() + 30_000 && subjectId !== 'custom';

  const start = () => {
    audio.unlock();
    const exams = plan.slots.map((s) => ({ ...s, attemptId: uid('att') }));
    const finalPlan = { ...plan, slots: exams };
    const titles: Record<string, string> = {};
    for (const s of exams) {
      const set = sets.find((x) => x.id === s.setId);
      titles[s.key] = set ? set.title : `${s.spec.name} 실전 연습`;
    }
    useSession.getState().start({ plan: finalPlan, strict, titles, startAt: startMode === 'sync' && syncPossible ? syncAt : undefined }, now());
    if (strict && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

  const total = totalSec(plan);
  const examCount = plan.slots.length;

  return (
    <div className="page page-narrow setup">
      <div className="page-head">
        <div>
          <a href="#/" className="small muted">
            ← 로비
          </a>
          <h1 style={{ marginTop: '0.5rem' }}>{full ? '전 과목 이어서 응시' : `${spec.name} 응시 준비`}</h1>
          <p>
            {FORMATS[format].name} · {full ? `${examCount}과목, 쉬는 시간 포함 ${fmtMinutes(total)}` : `${spec.count}문항 · ${spec.minutes}분 · ${spec.maxScore}점 만점`}
          </p>
        </div>
      </div>

      {!full && subjectId === 'custom' && (
        <section className="section panel">
          <h2 className="h-sm">시험 형식</h2>
          <div className="grid-3">
            <label className="field">
              <span>이름</span>
              <input className="input" value={override.name ?? ''} onChange={(e) => setOverride({ ...override, name: e.target.value })} />
            </label>
            <label className="field">
              <span>시간(분)</span>
              <input className="input" type="number" min={1} max={300} value={override.minutes ?? 50} onChange={(e) => setOverride({ ...override, minutes: Number(e.target.value) })} />
            </label>
            <label className="field">
              <span>문항 수</span>
              <input
                className="input"
                type="number"
                min={1}
                max={60}
                value={chosenSet ? chosenSet.count : override.count ?? 20}
                disabled={!!chosenSet}
                onChange={(e) => setOverride({ ...override, count: Number(e.target.value) })}
              />
            </label>
          </div>
          <label className="field">
            <span>단답형 문항 번호 (없으면 비워 두세요. 예: 16-22, 29, 30)</span>
            <input className="input" value={shortText} disabled={!!chosenSet} onChange={(e) => setShortText(e.target.value)} placeholder="없음" />
          </label>
        </section>
      )}

      {!full && subjectId !== 'custom' && (
        <section className="section panel">
          <div className="section-head">
            <h2 className="h-sm">시간과 문항</h2>
            <div className="row">
              <button className="btn btn-sm" onClick={() => setOverride({})} aria-pressed={!override.minutes}>
                정규 ({specFor(format, subjectId, names).minutes}분)
              </button>
              <button
                className="btn btn-sm"
                disabled={!!chosenSet}
                onClick={() => {
                  const base = specFor(format, subjectId, names);
                  setOverride({ minutes: Math.ceil(base.minutes / 2), count: Math.ceil(base.count / 2) });
                }}
              >
                하프 모의고사
              </button>
            </div>
          </div>
          <div className="grid-2">
            <label className="field">
              <span>시험 시간(분)</span>
              <input className="input" type="number" min={1} max={300} value={spec.minutes} onChange={(e) => setOverride({ ...override, minutes: Number(e.target.value) })} />
            </label>
            <label className="field">
              <span>문항 수</span>
              <input
                className="input"
                type="number"
                min={1}
                max={60}
                value={spec.count}
                disabled={!!chosenSet}
                onChange={(e) => setOverride({ ...override, count: Number(e.target.value) })}
              />
            </label>
          </div>
          {spec.grading === 'none' && subjectId !== ('custom' as SubjectId) && (
            <p className="tiny muted">문항 수를 바꾸면 등급 추정은 하지 않습니다.</p>
          )}
        </section>
      )}

      <section className="section panel">
        <div className="section-head">
          <h2 className="h-sm">시험지</h2>
          <a className="small" href="#/papers">
            시험지 보관함
          </a>
        </div>
        {full ? (
          <div className="full-list">
            {subjectsFor(format).map((s) => {
              const on = include[s.id] !== false;
              const sp = specFor(format, s.id, names);
              return (
                <div key={s.id} className={`full-row${on ? '' : ' is-off'}`}>
                  <label className="check">
                    <input type="checkbox" checked={on} onChange={(e) => setInclude({ ...include, [s.id]: e.target.checked })} />
                    <span>
                      <SubjectDot id={s.id} /> {sp.name}
                      <small>
                        {formatClock(s.startMin)} ~ {formatClock(s.startMin + s.minutes)}
                      </small>
                    </span>
                  </label>
                  <SetPicker
                    spec={sp}
                    value={fullSets[s.id] ?? ''}
                    onChange={(v) => setFullSets({ ...fullSets, [s.id]: v })}
                    disabled={!on}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <SetPicker spec={specFor(format, subjectId, names, override)} value={setId} onChange={setSetId} big />
        )}
        <p className="tiny muted">
          시험지 없이 시작하면 종이 시험지로 풀고 이 화면의 답안지에만 마킹합니다. 정답은 시험이 끝난 뒤 입력해도 됩니다.
        </p>
      </section>

      <section className="section panel">
        <h2 className="h-sm">진행 방식</h2>
        <label className="check">
          <input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} />
          <span>
            실전 규칙
            <small>일시정지 없음 · 답을 고치려면 수정테이프(몇 초 걸림) · 화면을 벗어나면 기록 · 종료령과 함께 답안지 회수 · 전체 화면</small>
          </span>
        </label>
        {!full && (
          <label className="check">
            <input type="checkbox" checked={withPrep} onChange={(e) => setWithPrep(e.target.checked)} />
            <span>
              준비 시간 10분 포함
              <small>예비령(답안지 배부)과 준비령(문제지 배부)을 거쳐 본령에 시작합니다. 대기 중에 바로 시작할 수 있습니다.</small>
            </span>
          </label>
        )}
        {subjectId !== 'custom' && (
          <div className="field">
            <span>시작 시각</span>
            <Seg
              label="시작 시각"
              value={startMode}
              onChange={setStartMode}
              options={[
                { value: 'now', label: '지금 바로' },
                { value: 'sync', label: `수능 시각에 맞춰 (${fmtClock(firstClock)})` },
              ]}
            />
            {startMode === 'sync' && !syncPossible && <small className="tiny" style={{ color: 'var(--pen)' }}>오늘 {fmtClock(firstClock)}이 지났습니다. 지금 바로 시작으로 진행합니다.</small>}
            {startMode === 'sync' && syncPossible && <small className="tiny muted">입실 후 {fmtClock(firstClock)}까지 대기실에서 기다립니다. 실제 수능과 같은 시간대에 몸을 맞출 때 쓰세요.</small>}
          </div>
        )}
      </section>

      <section className="section panel">
        <div className="section-head">
          <h2 className="h-sm">고사장 소음</h2>
          <a className="small" href="#/settings">
            소리 자세히
          </a>
        </div>
        <Seg
          label="소음 강도"
          value={settings.noiseLevel}
          onChange={(v: NoiseLevel) => settings.set({ noiseLevel: v })}
          options={(Object.keys(LEVEL_LABELS) as NoiseLevel[]).map((k) => ({ value: k, label: LEVEL_LABELS[k] }))}
        />
        <label className="check">
          <input type="checkbox" checked={settings.roomTone} onChange={(e) => settings.set({ roomTone: e.target.checked })} />
          <span>고사장 백색소음 (공조기·형광등)</span>
        </label>
      </section>

      <div className="setup-start">
        <button className="btn btn-omr btn-lg" onClick={start}>
          입실하기
        </button>
        <span className="small muted">
          {startMode === 'sync' && syncPossible
            ? `${fmtClock(firstClock)}에 시작합니다`
            : full || withPrep
              ? '10분 뒤 본령이 울립니다'
              : '입실하면 바로 본령이 울립니다'}
        </span>
      </div>
    </div>
  );
}

function fmtClock(sec: number) {
  return formatClock(Math.floor(sec / 60));
}

function SetPicker({ spec, value, onChange, disabled, big }: { spec: SubjectSpec; value: string; onChange: (v: string) => void; disabled?: boolean; big?: boolean }) {
  const sets = useLibrary((s) => s.sets);
  const format = useSettings((s) => s.format);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = sets.filter((s) => s.subjectId === spec.id);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files)) ids.push((await saveFile(f)).id);
      const title = Array.from(files)[0].name.replace(/\.[^.]+$/, '');
      const set: ExamSet = { ...newSet(spec, format, title), paperFileIds: ids };
      await useLibrary.getState().saveSet(set);
      onChange(set.id);
      toast('시험지를 보관함에 넣었습니다. 정답은 나중에 입력해도 됩니다.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className={`set-picker${big ? ' is-big' : ''}`}>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={`${spec.name} 시험지`}>
        <option value="">시험지 없이 (종이로 풀기)</option>
        {mine.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title}
            {s.paperFileIds.length ? '' : ' (파일 없음)'}
            {Object.keys(s.answerKey).length ? ' · 정답 있음' : ''}
          </option>
        ))}
      </select>
      <input ref={fileRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => void upload(e.target.files)} />
      <button className="btn" disabled={disabled || busy} onClick={() => fileRef.current?.click()}>
        {busy ? '여는 중…' : 'PDF·사진 열기'}
      </button>
      {value && (
        <button className="btn btn-ghost" onClick={() => go(`/papers/${value}`)} disabled={disabled}>
          정답 입력
        </button>
      )}
    </div>
  );
}

export function parseNumbers(text: string): number[] {
  const out = new Set<number>();
  for (const part of text.split(/[,\s]+/)) {
    const m = part.match(/^(\d+)\s*[-~]\s*(\d+)$/);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      for (let i = Math.min(a, b); i <= Math.max(a, b) && i - a < 100; i++) out.add(i);
    } else if (/^\d+$/.test(part)) out.add(Number(part));
  }
  return [...out].sort((a, b) => a - b);
}
