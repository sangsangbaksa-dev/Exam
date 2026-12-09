import { useState } from 'react';
import { gradeOf, useLibrary } from '../app/library';
import { fmtMinutes } from '../engine/schedule';
import type { SubjectId } from '../engine/types';
import { fmtDate, fmtScore, SubjectDot } from './common';

export function Records() {
  const { attempts, sets } = useLibrary();
  const [filter, setFilter] = useState<SubjectId | 'all'>('all');
  const subjects = [...new Map(attempts.map((a) => [a.subjectId, a.spec.name])).entries()];
  const list = attempts.filter((a) => filter === 'all' || a.subjectId === filter);
  const byDay = new Map<string, typeof list>();
  for (const a of list) {
    const k = fmtDate(a.createdAt);
    byDay.set(k, [...(byDay.get(k) ?? []), a]);
  }

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>응시 기록</h1>
          <p>
            {attempts.length}회 · 총 {fmtMinutes(attempts.reduce((a, x) => a + x.usedSec, 0))}
          </p>
        </div>
      </div>
      {subjects.length > 1 && (
        <div className="row" role="group" aria-label="과목 거르기">
          <button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            전체
          </button>
          {subjects.map(([id, name]) => (
            <button key={id} className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {list.length === 0 ? (
        <div className="empty">
          <p>아직 응시 기록이 없습니다.</p>
          <a className="btn btn-primary" href="#/">
            시간표에서 과목 고르기
          </a>
        </div>
      ) : (
        [...byDay.entries()].map(([day, items]) => (
          <section key={day} className="section">
            <h2 className="h-sm muted">{day}</h2>
            <ul className="record-list">
              {items.map((a) => {
                const g = gradeOf(a, sets);
                return (
                  <li key={a.id}>
                    <a href={`#/records/${a.id}`} className="record-item">
                      <SubjectDot id={a.subjectId} />
                      <span className="record-title">
                        {a.title}
                        <span className="tiny muted">
                          {a.spec.name} · {fmtMinutes(a.usedSec)}
                          {a.strict ? ' · 실전 규칙' : ''}
                        </span>
                      </span>
                      <span className="record-score">
                        {g.score == null ? <span className="muted small">채점 전</span> : <strong>{fmtScore(g.score)}</strong>}
                        {g.grade != null && <span className="tiny muted">{g.grade}등급</span>}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
