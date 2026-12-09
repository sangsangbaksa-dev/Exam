import { useRef } from 'react';
import { ALL_NOISES, audio, LEVEL_LABELS, NOISE_LABELS, type BellStyle, type NoiseKind, type NoiseLevel } from '../audio/engine';
import { useLibrary } from '../app/library';
import { useSettings } from '../app/settings';
import { ask, Seg, toast } from '../components/ui';
import { FORMATS } from '../engine/subjects';
import type { FormatId } from '../engine/types';
import { db } from '../lib/db';

export function SettingsView() {
  const s = useSettings();
  const importRef = useRef<HTMLInputElement>(null);

  const preview = (fn: () => void) => {
    audio.unlock();
    audio.setVolumes(s.volumes);
    fn();
  };

  const exportData = async () => {
    const [sets, attempts, notes] = await Promise.all([db.all('sets'), db.all('attempts'), db.all('notes')]);
    const data = { app: 'bonryeong', version: 1, exportedAt: new Date().toISOString(), settings: strip(s), sets, attempts, notes };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bonryeong-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'bonryeong') throw new Error('형식');
      const ok = await ask({
        title: '백업을 불러올까요?',
        body: `기록 ${data.attempts?.length ?? 0}개, 시험지 ${data.sets?.length ?? 0}개, 오답 ${data.notes?.length ?? 0}개. 같은 항목은 덮어씁니다. 시험지 파일(PDF)은 백업에 들어 있지 않습니다.`,
        ok: '불러오기',
      });
      if (!ok) return;
      for (const x of data.sets ?? []) await db.put('sets', x);
      for (const x of data.attempts ?? []) await db.put('attempts', x);
      for (const x of data.notes ?? []) await db.put('notes', x);
      if (data.settings) s.set(data.settings);
      await useLibrary.getState().load();
      toast('백업을 불러왔습니다.');
    } catch {
      toast('본령 백업 파일이 아닙니다.');
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  };

  return (
    <div className="page page-narrow settings">
      <div className="page-head">
        <h1>설정</h1>
      </div>

      <section className="section panel">
        <h2 className="h-sm">수험생</h2>
        <div className="grid-2">
          <label className="field">
            <span>이름 (수험표에 표시)</span>
            <input className="input" value={s.candidateName} onChange={(e) => s.set({ candidateName: e.target.value })} />
          </label>
          <label className="field">
            <span>시험일 (D-day)</span>
            <input className="input" type="date" value={s.dday} onChange={(e) => s.set({ dday: e.target.value })} />
          </label>
        </div>
        <div className="field">
          <span>시험 체제</span>
          <Seg
            label="시험 체제"
            value={s.format}
            onChange={(v: FormatId) => s.set({ format: v })}
            options={(Object.keys(FORMATS) as FormatId[]).map((k) => ({ value: k, label: FORMATS[k].name }))}
          />
          <small className="tiny muted">{FORMATS[s.format].detail}. 지난 기출을 2027학년도 이전 형식 그대로 풀 때는 이전 체제를 고르세요.</small>
        </div>
        {s.format === 'y2027' && (
          <div className="grid-2">
            <label className="field">
              <span>탐구 제1선택 과목</span>
              <input className="input" placeholder="예: 생활과 윤리" value={s.names.inquiry1} onChange={(e) => s.set({ names: { ...s.names, inquiry1: e.target.value } })} />
            </label>
            <label className="field">
              <span>탐구 제2선택 과목</span>
              <input className="input" placeholder="예: 사회·문화" value={s.names.inquiry2} onChange={(e) => s.set({ names: { ...s.names, inquiry2: e.target.value } })} />
            </label>
          </div>
        )}
        <label className="field">
          <span>제2외국어/한문 과목</span>
          <input className="input" placeholder="예: 일본어Ⅰ" value={s.names.language2} onChange={(e) => s.set({ names: { ...s.names, language2: e.target.value } })} />
        </label>
      </section>

      <section className="section panel">
        <h2 className="h-sm">타종과 안내 방송</h2>
        <div className="row">
          <Seg
            label="종소리"
            value={s.bellStyle}
            onChange={(v: BellStyle) => s.set({ bellStyle: v })}
            options={[
              { value: 'chime', label: '차임 (딩동댕동)' },
              { value: 'electronic', label: '전자벨' },
              { value: 'tone', label: '단음' },
            ]}
          />
          <button className="btn btn-sm" onClick={() => preview(() => audio.bell(s.bellStyle, 'long'))}>
            들어보기
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={s.announce} onChange={(e) => s.set({ announce: e.target.checked })} />
          <span>
            안내 방송
            <small>예비령·준비령·시작·종료 10분 전·종료를 음성으로 알려 줍니다. 기기에 한국어 음성이 있어야 합니다.</small>
          </span>
        </label>
        <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => preview(() => audio.announce('시험 종료 10분 전입니다.'))}>
          방송 들어보기
        </button>
        <label className="field">
          <span>타종·방송 크기</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volumes.bell} onChange={(e) => s.set({ volumes: { ...s.volumes, bell: Number(e.target.value) } })} />
        </label>
      </section>

      <section className="section panel">
        <h2 className="h-sm">고사장 소음</h2>
        <Seg
          label="소음 강도"
          value={s.noiseLevel}
          onChange={(v: NoiseLevel) => s.set({ noiseLevel: v })}
          options={(Object.keys(LEVEL_LABELS) as NoiseLevel[]).map((k) => ({ value: k, label: LEVEL_LABELS[k] }))}
        />
        <p className="tiny muted">소리는 내 자리 주변 여기저기에서 무작위로 납니다. 이어폰으로 들으면 방향까지 느껴집니다.</p>
        <ul className="noise-list">
          {ALL_NOISES.map((k: NoiseKind) => {
            const on = s.noises.includes(k);
            return (
              <li key={k}>
                <label className="check">
                  <input type="checkbox" checked={on} onChange={(e) => s.set({ noises: e.target.checked ? [...s.noises, k] : s.noises.filter((x) => x !== k) })} />
                  <span>{NOISE_LABELS[k]}</span>
                </label>
                <button className="btn btn-ghost btn-sm" onClick={() => preview(() => audio.play(k))}>
                  들어보기
                </button>
              </li>
            );
          })}
        </ul>
        <label className="field">
          <span>주변 소음 크기</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volumes.noise} onChange={(e) => s.set({ volumes: { ...s.volumes, noise: Number(e.target.value) } })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.roomTone} onChange={(e) => s.set({ roomTone: e.target.checked })} />
          <span>고사장 백색소음 (공조기·형광등 소리)</span>
        </label>
        <label className="field">
          <span>백색소음 크기</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volumes.room} onChange={(e) => s.set({ volumes: { ...s.volumes, room: Number(e.target.value) } })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.breakNoise} onChange={(e) => s.set({ breakNoise: e.target.checked })} />
          <span>쉬는 시간에도 소음 켜기</span>
        </label>
      </section>

      <section className="section panel">
        <h2 className="h-sm">시험장</h2>
        <div className="field">
          <span>시계</span>
          <Seg
            label="시계"
            value={s.clockMode}
            onChange={(v: 'exam' | 'real') => s.set({ clockMode: v })}
            options={[
              { value: 'exam', label: '수능 당일 시각' },
              { value: 'real', label: '지금 시각' },
            ]}
          />
          <small className="tiny muted">수능 당일 시각을 고르면 언제 시작하든 국어는 08:40, 수학은 10:30부터 시계가 갑니다.</small>
        </div>
        <label className="check">
          <input type="checkbox" checked={s.hideDigits} onChange={(e) => s.set({ hideDigits: e.target.checked })} />
          <span>
            남은 시간 숫자 숨기기
            <small>고사장에는 벽시계뿐입니다. 아날로그 시계만 보고 시간을 재는 연습을 합니다.</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.strict} onChange={(e) => s.set({ strict: e.target.checked })} />
          <span>실전 규칙을 기본으로</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.withPrep} onChange={(e) => s.set({ withPrep: e.target.checked })} />
          <span>준비 시간 10분을 기본으로</span>
        </label>
      </section>

      <section className="section panel">
        <h2 className="h-sm">데이터</h2>
        <p className="small muted">모든 기록과 시험지는 이 브라우저 안에만 저장되고 어디에도 보내지 않습니다. 기기를 바꿀 때는 백업 파일을 옮기세요.</p>
        <div className="row">
          <button className="btn" onClick={() => void exportData()}>
            백업 파일 받기
          </button>
          <button className="btn" onClick={() => importRef.current?.click()}>
            백업 불러오기
          </button>
          <input ref={importRef} type="file" accept="application/json" hidden onChange={(e) => void importData(e.target.files?.[0])} />
          <button
            className="btn btn-ghost btn-danger"
            onClick={async () => {
              const ok = await ask({ title: '모든 데이터를 지울까요?', body: '기록, 시험지, 오답노트, 필기가 모두 지워지고 되돌릴 수 없습니다.', ok: '모두 지우기', danger: true });
              if (!ok) return;
              for (const st of ['files', 'sets', 'attempts', 'notes', 'ink'] as const) await db.clear(st);
              await useLibrary.getState().load();
              toast('모든 데이터를 지웠습니다.');
            }}
          >
            모두 지우기
          </button>
        </div>
      </section>
    </div>
  );
}

function strip<T extends object>(o: T) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (typeof v !== 'function') out[k] = v;
  return out;
}
