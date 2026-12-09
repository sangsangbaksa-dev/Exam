import { useEffect, useMemo, useRef, useState } from 'react';
import { gradeOf, newSet, useLibrary } from '../app/library';
import { go } from '../app/router';
import { useSettings } from '../app/settings';
import { PaperViewer } from '../components/PaperViewer';
import { ask, Dialog, toast } from '../components/ui';
import { FORMATS, subjectsFor } from '../engine/subjects';
import type { ExamSet, StoredFile, SubjectId } from '../engine/types';
import { db, saveFile } from '../lib/db';
import { AnswerKeyEditor } from './AnswerKey';
import { fmtDate, fmtScore, specFor, SubjectDot } from './common';
import { parseNumbers } from './Setup';

export function Papers() {
  const { sets, attempts } = useLibrary();
  const [creating, setCreating] = useState(false);
  const format = useSettings((s) => s.format);
  const names = useSettings((s) => s.names);
  const order = [...subjectsFor(format).map((s) => s.id), 'custom' as SubjectId];
  const groups = order
    .map((id): { id: SubjectId | 'other'; list: ExamSet[] } => ({ id, list: sets.filter((s) => s.subjectId === id) }))
    .concat([{ id: 'other' as SubjectId | 'other', list: sets.filter((s) => !order.includes(s.subjectId)) }] as { id: SubjectId | 'other'; list: ExamSet[] }[])
    .filter((g) => g.list.length);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>시험지 보관함</h1>
          <p>PDF나 사진으로 시험지를 넣고 정답과 배점을 적어 두면, 응시가 끝나자마자 채점합니다.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          시험지 넣기
        </button>
      </div>
      {groups.length === 0 ? (
        <div className="empty">
          <p>보관함이 비어 있습니다.</p>
          <p className="small">평가원·교육청 기출 PDF나 사설 모의고사를 사진으로 찍어 넣을 수 있습니다. 파일은 이 기기 안에만 저장됩니다.</p>
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            첫 시험지 넣기
          </button>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.id} className="section">
            <h2 className="h-sm row">
              {g.id !== 'other' && <SubjectDot id={g.id} />}
              {g.id === 'other' ? '다른 체제' : g.id === 'custom' ? '직접 설정' : specFor(format, g.id, names).name}
            </h2>
            <ul className="paper-list">
              {g.list.map((s) => {
                const tries = attempts.filter((a) => a.setId === s.id);
                const best = tries.map((a) => gradeOf(a, sets).score).filter((x): x is number => x != null);
                const keyCount = Object.keys(s.answerKey).length;
                return (
                  <li key={s.id}>
                    <a href={`#/papers/${s.id}`} className="paper-item">
                      <span className="paper-item-title">{s.title}</span>
                      <span className="paper-item-meta tiny muted">
                        {s.count}문항 · {s.paperFileIds.length ? `파일 ${s.paperFileIds.length}개` : '파일 없음'} · {keyCount ? `정답 ${keyCount}/${s.count}` : '정답 미입력'}
                        {s.listeningFileId ? ' · 듣기 음원' : ''}
                      </span>
                      <span className="paper-item-score small">
                        {tries.length ? `${tries.length}회 응시${best.length ? ` · 최고 ${fmtScore(Math.max(...best))}점` : ''}` : '미응시'}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const format = useSettings((s) => s.format);
  const names = useSettings((s) => s.names);
  const [subject, setSubject] = useState<SubjectId>('korean');
  const [title, setTitle] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const options = [...subjectsFor(format).map((s) => specFor(format, s.id, names)), specFor(format, 'custom', names)];

  const create = async () => {
    setBusy(true);
    try {
      const spec = specFor(format, subject, names);
      const ids: string[] = [];
      for (const f of files) ids.push((await saveFile(f)).id);
      const t = title.trim() || files[0]?.name.replace(/\.[^.]+$/, '') || `${spec.name} 시험지`;
      const set: ExamSet = { ...newSet(spec, format, t), paperFileIds: ids };
      await useLibrary.getState().saveSet(set);
      onClose();
      go(`/papers/${set.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="시험지 넣기" onClose={onClose}>
      <label className="field">
        <span>영역</span>
        <select className="select" value={subject} onChange={(e) => setSubject(e.target.value as SubjectId)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>이름</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 2026학년도 9월 모평 국어" />
      </label>
      <label className="field">
        <span>파일 (PDF 또는 쪽마다 찍은 사진, 여러 장 가능)</span>
        <input className="input" type="file" accept="application/pdf,image/*" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      </label>
      <p className="tiny muted">파일 없이 만들어도 됩니다. 종이 시험지를 풀고 정답만 넣어 채점할 때 쓰세요.</p>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>
          취소
        </button>
        <button className="btn btn-primary" onClick={() => void create()} disabled={busy}>
          {busy ? '넣는 중…' : '만들기'}
        </button>
      </div>
    </Dialog>
  );
}

export function PaperEdit({ id }: { id: string }) {
  const { sets, attempts } = useLibrary();
  const stored = sets.find((s) => s.id === id);
  const [draft, setDraft] = useState<ExamSet | null>(stored ?? null);
  const names = useSettings((s) => s.names);
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [shortText, setShortText] = useState('');
  const [showPaper, setShowPaper] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (stored && (!draft || draft.id !== stored.id)) {
      setDraft(stored);
      setShortText(stored.shortAnswers.join(', '));
    }
  }, [stored?.id]);

  useEffect(() => {
    if (draft) setShortText(draft.shortAnswers.join(', '));
  }, [draft?.id]);

  useEffect(() => {
    if (!draft) return;
    let cancel = false;
    Promise.all([...draft.paperFileIds, draft.listeningFileId].filter(Boolean).map((f) => db.get('files', f!))).then((list) => {
      if (!cancel) setFiles(list.filter(Boolean) as StoredFile[]);
    });
    return () => {
      cancel = true;
    };
  }, [draft?.paperFileIds.join('|'), draft?.listeningFileId]);

  const spec = useMemo(() => (draft ? specFor(draft.format, draft.subjectId, names, { count: draft.count, shortAnswers: draft.shortAnswers }) : null), [draft, names]);

  if (!draft || !spec) {
    return (
      <div className="page">
        <div className="empty">
          <p>시험지를 찾을 수 없습니다.</p>
          <a className="btn" href="#/papers">
            보관함으로
          </a>
        </div>
      </div>
    );
  }

  const update = (next: ExamSet) => {
    setDraft(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void useLibrary.getState().saveSet(next), 300);
  };

  const addFiles = async (list: FileList | null, kind: 'paper' | 'listening') => {
    if (!list?.length) return;
    const ids: string[] = [];
    for (const f of Array.from(list)) ids.push((await saveFile(f)).id);
    if (kind === 'paper') update({ ...draft, paperFileIds: [...draft.paperFileIds, ...ids] });
    else update({ ...draft, listeningFileId: ids[0] });
    toast(kind === 'paper' ? '시험지 파일을 넣었습니다.' : '듣기 음원을 넣었습니다. 영어 본령과 함께 재생됩니다.');
  };

  const removeFile = async (fid: string) => {
    const ok = await ask({ title: '파일을 뺄까요?', ok: '빼기', danger: true });
    if (!ok) return;
    const used = sets.some((s) => s.id !== draft.id && (s.paperFileIds.includes(fid) || s.listeningFileId === fid));
    if (!used) await db.delete('files', fid);
    update({
      ...draft,
      paperFileIds: draft.paperFileIds.filter((f) => f !== fid),
      listeningFileId: draft.listeningFileId === fid ? undefined : draft.listeningFileId,
    });
  };

  const tries = attempts.filter((a) => a.setId === draft.id);

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <a href="#/papers" className="small muted">
            ← 시험지 보관함
          </a>
          <h1 style={{ marginTop: '0.5rem' }}>{draft.title || '이름 없는 시험지'}</h1>
          <p>
            {FORMATS[draft.format].name} · {spec.name} · {draft.count}문항
          </p>
        </div>
        <a className="btn btn-omr btn-lg" href={`#/setup?subject=${draft.subjectId}&set=${draft.id}`}>
          이 시험지로 응시
        </a>
      </div>

      <section className="section panel">
        <div className="grid-2">
          <label className="field">
            <span>이름</span>
            <input className="input" value={draft.title} onChange={(e) => update({ ...draft, title: e.target.value })} />
          </label>
          <label className="field">
            <span>문항 수</span>
            <input
              className="input"
              type="number"
              min={1}
              max={60}
              value={draft.count}
              onChange={(e) => {
                const count = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                update({ ...draft, count, shortAnswers: draft.shortAnswers.filter((q) => q <= count) });
              }}
            />
          </label>
        </div>
        <label className="field">
          <span>단답형 문항 번호</span>
          <input
            className="input"
            value={shortText}
            placeholder="없음"
            onChange={(e) => setShortText(e.target.value)}
            onBlur={() => update({ ...draft, shortAnswers: parseNumbers(shortText).filter((q) => q <= draft.count) })}
          />
        </label>
      </section>

      <section className="section panel">
        <div className="section-head">
          <h2 className="h-sm">파일</h2>
          <div className="row">
            <label className="btn btn-sm">
              시험지 추가
              <input type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => void addFiles(e.target.files, 'paper')} />
            </label>
            {draft.subjectId === 'english' && (
              <label className="btn btn-sm">
                듣기 음원
                <input type="file" accept="audio/*" hidden onChange={(e) => void addFiles(e.target.files, 'listening')} />
              </label>
            )}
          </div>
        </div>
        {files.length === 0 ? (
          <p className="small muted">파일이 없습니다. 종이 시험지로 풀 때는 비워 둬도 됩니다.</p>
        ) : (
          <ul className="file-list">
            {files.map((f) => (
              <li key={f.id}>
                <span>{f.id === draft.listeningFileId ? '듣기 음원 · ' : ''}{f.name}</span>
                <span className="tiny muted">{f.size < 1024 * 1024 ? `${Math.max(1, Math.round(f.size / 1024))}KB` : `${(f.size / 1024 / 1024).toFixed(1)}MB`}</span>
                <button className="btn btn-ghost btn-sm btn-danger" onClick={() => void removeFile(f.id)}>
                  빼기
                </button>
              </li>
            ))}
          </ul>
        )}
        {draft.paperFileIds.length > 0 && (
          <>
            <button className="btn btn-sm" onClick={() => setShowPaper((v) => !v)}>
              {showPaper ? '미리보기 닫기' : '미리보기'}
            </button>
            {showPaper && (
              <div className="paper-preview">
                <PaperViewer fileIds={draft.paperFileIds} readOnly />
              </div>
            )}
          </>
        )}
      </section>

      <section className="section panel">
        <h2 className="h-sm">정답과 배점</h2>
        <AnswerKeyEditor set={draft} spec={spec} onChange={update} />
      </section>

      {tries.length > 0 && (
        <section className="section">
          <h2 className="h-sm">이 시험지 응시 기록</h2>
          <ul className="recent-list">
            {tries.map((a) => (
              <li key={a.id}>
                <a href={`#/records/${a.id}`}>
                  <span className="recent-title">{fmtDate(a.createdAt, true)}</span>
                  <strong className="recent-score">{fmtScore(gradeOf(a, sets).score)}점</strong>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div>
        <button
          className="btn btn-ghost btn-danger"
          onClick={async () => {
            const ok = await ask({
              title: '시험지를 삭제할까요?',
              body: '파일과 정답이 지워집니다. 응시 기록은 남지만 채점 결과는 사라집니다.',
              ok: '삭제',
              danger: true,
            });
            if (!ok) return;
            await useLibrary.getState().deleteSet(draft.id);
            go('/papers');
          }}
        >
          시험지 삭제
        </button>
      </div>
    </div>
  );
}
