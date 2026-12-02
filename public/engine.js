export const SUBJECTS = [
  { id: 'korean', name: '국어', minutes: 80, questions: 45, start: '08:40', period: '1교시' },
  { id: 'math', name: '수학', minutes: 100, questions: 30, start: '10:30', period: '2교시' },
  { id: 'english', name: '영어', minutes: 70, questions: 45, start: '13:10', period: '3교시' },
  { id: 'history', name: '한국사', minutes: 30, questions: 20, start: '14:50', period: '4교시' },
  { id: 'inquiry', name: '탐구', minutes: 30, questions: 20, start: '15:35', period: '4교시' },
];

const MINUTE_MS = 60_000;

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

export function createSession({ subjectId, minutes, questions, start, title } = {}, now = Date.now()) {
  const preset = SUBJECTS.find((subject) => subject.id === subjectId) ?? SUBJECTS[0];
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`,
    subjectId: subjectId || preset.id,
    title: typeof title === 'string' && title.trim() ? title.trim() : preset.name,
    minutes: positiveInteger(minutes, preset.minutes),
    questions: positiveInteger(questions, preset.questions),
    start: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start) ? start : preset.start,
    startedAt: now,
    endedAt: null,
    status: 'running',
    // Store completed running segments independently from the current timestamp.
    accumulatedMs: 0,
    resumedAt: now,
    laps: [],
  };
}

export function elapsedMs(session, now = Date.now()) {
  const accumulated = session.accumulatedMs ?? 0;
  const lastLap = session.laps.at(-1)?.elapsed ?? 0;
  const segment = session.status === 'running'
    ? Math.max(0, now - (session.resumedAt ?? session.startedAt))
    : 0;
  return Math.min(session.minutes * MINUTE_MS, Math.max(lastLap, accumulated + segment));
}

export function pauseSession(session, now = Date.now()) {
  if (session.status !== 'running') return session;
  if (elapsedMs(session, now) >= session.minutes * MINUTE_MS) return finishSession(session, now);
  return { ...session, status: 'paused', accumulatedMs: elapsedMs(session, now), resumedAt: null };
}

export function resumeSession(session, now = Date.now()) {
  if (session.status !== 'paused') return session;
  return { ...session, status: 'running', resumedAt: now };
}

export function addLap(session, now = Date.now()) {
  if (session.status !== 'running') return session;
  if (session.laps.length >= session.questions) return session;
  const elapsed = elapsedMs(session, now);
  if (elapsed >= session.minutes * MINUTE_MS) return finishSession(session, now);
  const previous = session.laps.at(-1)?.elapsed ?? 0;
  if (elapsed <= previous) return session;
  return {
    ...session,
    laps: [...session.laps, { number: session.laps.length + 1, ms: elapsed - previous, elapsed }],
  };
}

export function finishSession(session, now = Date.now()) {
  if (session.status === 'finished') return session;
  const duration = session.minutes * MINUTE_MS;
  const elapsed = elapsedMs(session, now);
  const endedAt = session.status === 'running' && elapsed === duration
    ? (session.resumedAt ?? session.startedAt) + duration - (session.accumulatedMs ?? 0)
    : Math.max(session.startedAt, now);
  return { ...session, status: 'finished', accumulatedMs: elapsed, resumedAt: null, endedAt };
}

export function pace(session, now = Date.now()) {
  const duration = session.minutes * MINUTE_MS;
  const elapsed = elapsedMs(session, now);
  const completed = session.laps.length;
  const recorded = session.laps.at(-1)?.elapsed ?? 0;
  const target = duration / session.questions;
  const targetElapsed = completed * target;
  return {
    elapsed,
    remaining: duration - elapsed,
    progress: elapsed / duration,
    average: completed ? recorded / completed : 0,
    target,
    targetElapsed,
    difference: recorded - targetElapsed,
    completed,
    expected: elapsed / target,
  };
}
