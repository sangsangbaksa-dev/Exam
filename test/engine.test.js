import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SUBJECTS, addLap, createSession, elapsedMs, finishSession, pace, pauseSession, resumeSession,
} from '../public/engine.js';

test('presets and custom values configure a session', () => {
  assert.equal(SUBJECTS.length, 5);
  const session = createSession({ subjectId: 'math', minutes: 10, questions: 5, start: '07:05', title: ' 연습 ' }, 0);
  assert.equal(session.title, '연습');
  assert.equal(session.minutes, 10);
  assert.equal(session.questions, 5);
  assert.equal(session.start, '07:05');
  assert.equal(session.startedAt, 0);
  const fallback = createSession({ subjectId: 'math', minutes: 0, questions: 1.5, start: '24:00' }, 0);
  assert.equal(fallback.minutes, 100);
  assert.equal(fallback.questions, 30);
  assert.equal(fallback.start, '10:30');
});

test('pausing, restoring and resuming count only running time', () => {
  const original = createSession({ minutes: 1 }, 1000);
  const firstLap = addLap(original, 3000);
  const paused = pauseSession(firstLap, 5000);
  const restored = JSON.parse(JSON.stringify(paused));
  assert.equal(elapsedMs(restored, 100_000), 4000);
  assert.equal(addLap(restored, 100_000), restored);
  const resumed = resumeSession(restored, 100_000);
  const nextLap = addLap(resumed, 103_000);
  assert.deepEqual(nextLap.laps, [
    { number: 1, ms: 2000, elapsed: 2000 },
    { number: 2, ms: 5000, elapsed: 7000 },
  ]);
  assert.deepEqual(original.laps, []);
  assert.equal(original.status, 'running');
  assert.equal(restored.status, 'paused');
});

test('expiration clamps time, including when restored after a sleep or reload', () => {
  const session = createSession({ minutes: 1 }, 1000);
  const paused = pauseSession(session, 6000);
  const resumed = resumeSession(paused, 100_000);
  const restored = JSON.parse(JSON.stringify(resumed));
  assert.equal(elapsedMs(restored, 155_000), 60_000);
  const finished = finishSession(restored, 200_000);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.endedAt, 155_000);
  assert.equal(elapsedMs(finished, 400_000), 60_000);
  assert.equal(addLap(finished, 500_000), finished);
  assert.equal(finishSession(finished, 500_000), finished);
  assert.equal(pauseSession(restored, 155_000).status, 'finished');
  assert.equal(addLap(restored, 155_000).status, 'finished');
});

test('manual finish freezes elapsed time and laps cap at the configured question count', () => {
  const session = createSession({ minutes: 1, questions: 1 }, 1000);
  assert.equal(elapsedMs(session, 900), 0);
  assert.equal(addLap(session, 1000), session);
  const lap = addLap(session, 2000);
  assert.equal(addLap(lap, 3000), lap);
  const paused = pauseSession(lap, 4000);
  const finished = finishSession(paused, 9000);
  assert.equal(elapsedMs(finished, 10_000), 3000);
  assert.equal(finished.endedAt, 9000);
  assert.equal(resumeSession(finished, 10_000), finished);
});

test('pace tracks target, run time, recorded average and schedule difference', () => {
  const session = createSession({ minutes: 1, questions: 4 }, 0);
  assert.equal(pace(session, 0).average, 0);
  const measured = addLap(addLap(session, 10_000), 34_000);
  assert.deepEqual(pace(measured, 45_000), {
    elapsed: 45_000,
    remaining: 15_000,
    progress: 0.75,
    average: 17_000,
    target: 15_000,
    targetElapsed: 30_000,
    difference: 4000,
    completed: 2,
    expected: 3,
  });
});
