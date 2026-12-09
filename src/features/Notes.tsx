import { useEffect, useState } from 'react';
import { nextDue, REVIEW_STEPS, useLibrary } from '../app/library';
import { useRoute } from '../app/router';
import { ask, toast } from '../components/ui';
import type { Cause, Note } from '../engine/types';
import { db, saveFile } from '../lib/db';
import { CAUSE_LABELS, fmtDate, SubjectDot } from './common';

type Filter = 'due' | 'all' | 'done';

export function Notes() {
  const notes = useLibrary((s) => s.notes);
  const route = useRoute();
  const [filter, setFilter] = useState<Filter>(route.query.get('due') ? 'due' : 'all');
  const [cause, setCause] = useState<Cause | 'all'>('all');
  const t = Date.now();
  const due = notes.filter((n) => n.dueAt != null && n.dueAt <= t);
  const list = notes
    .filter((n) => (filter === 'due' ? n.dueAt != null && n.dueAt <= t : filter === 'done' ? n.dueAt == null : true))
    .filter((n) => cause === 'all' || n.cause === cause);

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>오답노트</h1>
          <p>틀린 문항을 1일, 3일, 7일, 14일, 30일 간격으로 다시 보여 드립니다. 다시 풀어 맞히면 다음 간격으로 넘어갑니다.</p>
        </div>
      </div>
      <div className="row">
        <button className="chip" aria-pressed={filter === 'due'} onClick={() => setFilter('due')}>
          오늘 복습 {due.length}
        </button>
        <button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          전체 {notes.length}
        </button>
        <button className="chip" aria-pressed={filter === 'done'} onClick={() => setFilter('done')}>
          졸업 {notes.filter((n) => n.dueAt == null).length}
        </button>
        <span className="row-gap" />
        <select className="select select-sm" value={cause} onChange={(e) => setCause(e.target.value as Cause | 'all')} aria-label="틀린 이유로 거르기">
          <option value="all">모든 이유</option>
          {(Object.keys(CAUSE_LABELS) as Cause[]).map((c) => (
            <option key={c} value={c}>
              {CAUSE_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <div className="empty">
          <p>{filter === 'due' ? '오늘 복습할 문항이 없습니다.' : '오답노트가 비어 있습니다.'}</p>
          <p className="small">채점 결과 화면에서 틀린 문항을 넣을 수 있습니다.</p>
        </div>
      ) : (
        <ul className="note-list">
          {list.map((n) => (
            <NoteCard key={n.id} note={n} />
          ))}
        </ul>
      )}
    </div>
  );
}

function NoteCard({ note }: { note: Note }) {
  const [memo, setMemo] = useState(note.memo);
  const [img, setImg] = useState<string | null>(null);
  const save = (patch: Partial<Note>) => useLibrary.getState().saveNote({ ...note, ...patch });

  useEffect(() => {
    if (!note.imageFileId) return setImg(null);
    let url: string | null = null;
    void db.get('files', note.imageFileId).then((f) => {
      if (f) {
        url = URL.createObjectURL(f.blob);
        setImg(url);
      }
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [note.imageFileId]);

  const isDue = note.dueAt != null && note.dueAt <= Date.now();

  return (
    <li className={`note${isDue ? ' is-due' : ''}`}>
      <div className="note-head">
        <SubjectDot id={note.subjectId} />
        <a href={`#/records/${note.attemptId}`} className="note-title">
          {note.title}
        </a>
        <strong className="note-q">{note.q}번</strong>
      </div>
      <p className="small">
        내 답 <b>{note.mine?.replace(/^_+/, '') ?? '없음'}</b> · 정답 <b className="pen">{note.correct ?? '?'}</b>
      </p>
      {img && <img src={img} alt={`${note.q}번 문항`} className="note-img" />}
      <div className="row" role="group" aria-label="틀린 이유">
        {(Object.keys(CAUSE_LABELS) as Cause[]).map((c) => (
          <button key={c} className="chip" aria-pressed={note.cause === c} onClick={() => void save({ cause: note.cause === c ? null : c })}>
            {CAUSE_LABELS[c]}
          </button>
        ))}
      </div>
      <textarea
        className="textarea"
        value={memo}
        placeholder="왜 틀렸는지, 다음엔 어떻게 접근할지"
        onChange={(e) => setMemo(e.target.value)}
        onBlur={() => memo !== note.memo && void save({ memo })}
      />
      <div className="row row-between">
        <span className="tiny muted">
          {fmtDate(note.createdAt)} 추가 ·{' '}
          {note.dueAt == null ? '복습 졸업' : isDue ? `복습 ${note.stage + 1}회차 차례` : `다음 복습 ${fmtDate(note.dueAt)}`}
        </span>
        <span className="row">
          {!note.imageFileId && (
            <label className="btn btn-ghost btn-sm">
              사진 붙이기
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const stored = await saveFile(f);
                  await save({ imageFileId: stored.id });
                }}
              />
            </label>
          )}
          {note.dueAt != null && (
            <>
              <button
                className="btn btn-sm"
                onClick={() => {
                  void save({ stage: 0, dueAt: nextDue(0) });
                  toast('내일 다시 보여 드립니다.');
                }}
              >
                또 틀림
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  const stage = note.stage + 1;
                  const due = nextDue(stage);
                  void save({ stage, dueAt: due });
                  toast(due ? `${REVIEW_STEPS[stage]}일 뒤에 다시 봅니다.` : '이 문항은 졸업했습니다.');
                }}
              >
                맞혔음
              </button>
            </>
          )}
          <button
            className="btn btn-ghost btn-sm btn-danger"
            onClick={async () => {
              if (await ask({ title: '이 오답을 지울까요?', ok: '지우기', danger: true })) void useLibrary.getState().deleteNote(note.id);
            }}
          >
            지우기
          </button>
        </span>
      </div>
    </li>
  );
}
