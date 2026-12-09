import { useMemo } from 'react';
import { gradeOf, useLibrary } from '../app/library';
import { go } from '../app/router';
import { useSettings } from '../app/settings';
import { FORMATS, formatClock } from '../engine/subjects';
import { fmtMinutes } from '../engine/schedule';
import { daysUntil, fmtDate, fmtScore, SubjectDot, useSubjects } from './common';

export function Lobby() {
  const subjects = useSubjects();
  const { format, dday, candidateName } = useSettings();
  const { attempts, sets, notes } = useLibrary();
  const days = daysUntil(dday);

  const week = useMemo(() => {
    const since = Date.now() - 7 * 86400000;
    const list = attempts.filter((a) => a.createdAt >= since);
    return { count: list.length, sec: list.reduce((a, x) => a + x.usedSec, 0) };
  }, [attempts]);

  const due = notes.filter((n) => n.dueAt != null && n.dueAt <= Date.now());
  const recent = attempts.slice(0, 5);
  const periods = groupByPeriod(subjects);

  return (
    <div className="page lobby">
      <section className="ticket" aria-labelledby="ticket-title">
        <div className="ticket-top">
          <div>
            <p className="ticket-kicker">대학수학능력시험 실전 연습 · {FORMATS[format].name}</p>
            <h1 id="ticket-title" className="ticket-title">
              수험표
            </h1>
          </div>
          <div className="ticket-dday" aria-label={days == null ? '시험일 미설정' : `시험까지 ${days}일`}>
            <span className="ticket-dday-num">{days == null ? '–' : days > 0 ? `D-${days}` : days === 0 ? 'D-DAY' : `D+${-days}`}</span>
            <span className="ticket-dday-date">{dday.replaceAll('-', '. ')}.</span>
          </div>
        </div>
        <dl className="ticket-meta">
          <div>
            <dt>성명</dt>
            <dd>{candidateName || <a href="#/settings">이름 적기</a>}</dd>
          </div>
          <div>
            <dt>지난 7일</dt>
            <dd>
              {week.count}회 · {fmtMinutes(week.sec)}
            </dd>
          </div>
          <div>
            <dt>시험지</dt>
            <dd>{sets.length}부</dd>
          </div>
        </dl>
        <table className="timetable">
          <caption className="sr-only">시험 시간표. 과목을 누르면 그 과목만 응시합니다.</caption>
          <thead>
            <tr>
              <th scope="col">교시</th>
              <th scope="col">영역</th>
              <th scope="col">시험 시간</th>
              <th scope="col" className="tt-num">
                문항
              </th>
              <th scope="col">
                <span className="sr-only">응시</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {periods.map(({ period, list }) =>
              list.map((s, i) => (
                <tr key={s.id} className="tt-row" onClick={() => go(`/setup?subject=${s.id}`)}>
                  {i === 0 && (
                    <th scope="row" rowSpan={list.length} className="tt-period">
                      {period}
                    </th>
                  )}
                  <td className="tt-subject">
                    <span>
                      <SubjectDot id={s.id} />
                      {s.name}
                    </span>
                  </td>
                  <td className="tt-time">
                    {formatClock(s.startMin)} ~ {formatClock(s.startMin + s.minutes)}
                    <span className="muted"> ({s.minutes}분)</span>
                  </td>
                  <td className="tt-num">{s.count}</td>
                  <td className="tt-go">
                    <a
                      className="btn btn-sm"
                      href={`#/setup?subject=${s.id}`}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`${s.name} 응시하기`}
                    >
                      응시
                    </a>
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
        <div className="ticket-actions">
          <a className="btn btn-primary btn-lg" href="#/setup?mode=full">
            전 과목 이어서 응시
          </a>
          <a className="btn btn-lg" href="#/setup?subject=custom">
            직접 설정한 시험
          </a>
        </div>
      </section>

      <div className="grid-2 lobby-lower">
        <section className="section">
          <div className="section-head">
            <h2>오늘 복습할 오답</h2>
            <a href="#/notes" className="small">
              오답노트
            </a>
          </div>
          {due.length === 0 ? (
            <p className="muted small">
              {notes.length ? '오늘 다시 볼 문항이 없습니다. 복습 주기가 돌아오면 여기에 나옵니다.' : '채점 후 틀린 문항을 오답노트에 넣으면 1일, 3일, 7일 간격으로 다시 보여 드립니다.'}
            </p>
          ) : (
            <ul className="due-list">
              {due.slice(0, 6).map((n) => (
                <li key={n.id}>
                  <a href="#/notes?due=1">
                    <SubjectDot id={n.subjectId} />
                    <span>{n.title}</span>
                    <strong>{n.q}번</strong>
                  </a>
                </li>
              ))}
              {due.length > 6 && <li className="muted small">외 {due.length - 6}문항</li>}
            </ul>
          )}
        </section>

        <section className="section">
          <div className="section-head">
            <h2>최근 응시</h2>
            <a href="#/records" className="small">
              전체 기록
            </a>
          </div>
          {recent.length === 0 ? (
            <p className="muted small">아직 응시 기록이 없습니다. 위 시간표에서 과목을 골라 첫 시험을 시작하세요.</p>
          ) : (
            <ul className="recent-list">
              {recent.map((a) => {
                const g = gradeOf(a, sets);
                return (
                  <li key={a.id}>
                    <a href={`#/records/${a.id}`}>
                      <SubjectDot id={a.subjectId} />
                      <span className="recent-title">{a.title}</span>
                      <span className="muted tiny">{fmtDate(a.createdAt)}</span>
                      <strong className="recent-score">{g.score == null ? '채점 전' : `${fmtScore(g.score)}점`}</strong>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function groupByPeriod<T extends { period: number }>(list: T[]) {
  const out: { period: number; list: T[] }[] = [];
  for (const s of list) {
    const last = out[out.length - 1];
    if (last && last.period === s.period) last.list.push(s);
    else out.push({ period: s.period, list: [s] });
  }
  return out;
}
