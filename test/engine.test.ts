import { describe, expect, it } from 'vitest';
import { buildPlan, cuesFor, positionAt, totalSec } from '../src/engine/schedule';
import { resolveSpec, subjectsFor } from '../src/engine/subjects';
import { estimateGrade, estimateSpent, gradeAttempt, lapSegments, parseKeyString } from '../src/engine/grading';
import type { MarkEvent } from '../src/engine/types';

const full2028 = () =>
  buildPlan({
    format: 'y2028',
    mode: 'full',
    withPrep: true,
    exams: subjectsFor('y2028').map((spec, i) => ({ spec, attemptId: `a${i}` })),
  });

describe('수능 시간표', () => {
  it('2028 전 과목은 08:30 준비부터 18:05 종료까지 이어진다', () => {
    const plan = full2028();
    expect(plan.blocks[0].kind).toBe('prep');
    expect(plan.blocks[0].clockStartSec).toBe((8 * 60 + 30) * 60);
    expect(totalSec(plan)).toBe((18 * 60 + 5 - (8 * 60 + 30)) * 60);
    const lunch = plan.blocks.find((b) => b.label === '점심시간');
    expect(lunch?.durationSec).toBe(50 * 60);
  });

  it('위치 계산은 가상 시계를 수능 시각으로 맞춘다', () => {
    const plan = full2028();
    // 준비 10분 + 국어 30분 경과 = 09:10
    const pos = positionAt(plan, 40 * 60);
    expect(pos.block?.kind).toBe('exam');
    expect(pos.block?.label).toBe('국어');
    expect(pos.clockSec).toBe((9 * 60 + 10) * 60);
    expect(pos.remaining).toBe(50 * 60);
    expect(positionAt(plan, totalSec(plan) + 5).done).toBe(true);
  });

  it('2027 탐구는 2분 회수 후 바로 제2선택이 이어진다', () => {
    const specs = subjectsFor('y2027').filter((s) => s.id === 'inquiry1' || s.id === 'inquiry2');
    const plan = buildPlan({ format: 'y2027', mode: 'full', withPrep: true, exams: specs.map((spec, i) => ({ spec, attemptId: `x${i}` })) });
    const kinds = plan.blocks.map((b) => `${b.kind}:${b.durationSec / 60}`);
    expect(kinds).toEqual(['prep:10', 'exam:30', 'prep:2', 'exam:30']);
  });

  it('타종: 예비령·준비령·본령·10분 전·종료령', () => {
    const plan = buildPlan({ format: 'y2028', mode: 'single', withPrep: true, exams: [{ spec: resolveSpec('y2028', 'korean'), attemptId: 'k' }] });
    const cues = cuesFor(plan).map((c) => `${c.kind}@${c.at / 60}`);
    expect(cues).toEqual(['yebi@0', 'junbi@5', 'start@10', 'ten@80', 'end@90']);
  });

  it('준비 시간 없이 시작하면 본령부터 울린다', () => {
    const plan = buildPlan({ format: 'y2028', mode: 'single', withPrep: false, exams: [{ spec: resolveSpec('y2028', 'history'), attemptId: 'h' }] });
    expect(cuesFor(plan).map((c) => c.kind)).toEqual(['start', 'ten', 'end']);
  });

  it('하프 모의고사로 줄이면 만점과 섹션이 바뀐다', () => {
    const spec = resolveSpec('y2028', 'math', { count: 15, minutes: 50 });
    expect(spec.maxScore).toBe(50);
    expect(spec.shortAnswers).toEqual([]);
    expect(spec.grading).toBe('none');
  });
});

describe('채점', () => {
  const spec = resolveSpec('y2028', 'history');
  const key = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, String((i % 5) + 1)]));

  it('원점수와 절대평가 등급', () => {
    const answers: Record<number, string> = { ...key };
    answers[1] = '5';
    answers[2] = '5';
    const g = gradeAttempt({ spec, answers, flags: {}, events: [] }, { answerKey: key, points: { 1: 3, 2: 3 } });
    expect(g.correct).toBe(18);
    expect(g.score).toBe(36); // 3점 두 문항을 틀리고 기본 2점 18개를 맞힘
    expect(g.grade).toBe(2);
  });

  it('바꿔서 틀린 문항, 찍은 문항을 찾는다', () => {
    const events: MarkEvent[] = [
      { t: 30, q: 1, v: '1', prev: null },
      { t: 60, q: 2, v: '3', prev: null },
      { t: 900, q: 1, v: '4', prev: '1' },
      { t: 910, q: 2, v: '2', prev: '3' },
    ];
    const g = gradeAttempt({ spec, answers: { 1: '4', 2: '2', 3: '1' }, flags: { 3: true }, events }, { answerKey: key, points: {} });
    expect(g.changedToWrong).toEqual([1]);
    expect(g.changedToRight).toEqual([2]);
    expect(g.guessedWrong).toEqual([3]);
    expect(g.results[0].changes).toBe(1);
    expect(g.blank).toBe(17);
  });

  it('정답표가 없으면 점수를 내지 않는다', () => {
    const g = gradeAttempt({ spec, answers: { 1: '1' }, flags: {}, events: [] }, null);
    expect(g.hasKey).toBe(false);
    expect(g.score).toBeNull();
    expect(g.results[0].verdict).toBe('unknown');
  });

  it('직접 입력한 점수가 우선한다', () => {
    const g = gradeAttempt({ spec, answers: {}, flags: {}, events: [], manualScore: 47 }, null);
    expect(g.score).toBe(47);
    expect(g.grade).toBe(1);
  });

  it('등급 추정', () => {
    expect(estimateGrade('english', 90)).toBe(1);
    expect(estimateGrade('english', 89)).toBe(2);
    expect(estimateGrade('english', 12)).toBe(9);
    expect(estimateGrade('history', 40)).toBe(1);
    expect(estimateGrade('history', 35)).toBe(2);
    expect(estimateGrade('history', 34)).toBe(3);
    expect(estimateGrade('language2', 45)).toBe(1);
    expect(estimateGrade('language2', 44)).toBe(2);
    expect(estimateGrade('relative', 88, [92, 85, 77])).toBe(2);
    expect(estimateGrade('relative', 50, [92, 85, 77])).toBe(4);
    expect(estimateGrade('relative', 88)).toBeNull();
  });

  it('15초 안에 고친 마킹은 바꾼 답으로 세지 않는다', () => {
    const g = gradeAttempt(
      {
        spec,
        answers: { 1: '2' },
        flags: {},
        events: [
          { t: 10, q: 1, v: '3', prev: null },
          { t: 14, q: 1, v: '2', prev: '3' },
        ],
      },
      { answerKey: key, points: {} },
    );
    expect(g.results[0].changes).toBe(0);
    expect(g.results[0].first).toBe('2');
  });

  it('단답형 빈 자리는 무시하고, 가운데가 비면 오답이다', () => {
    const m = resolveSpec('y2028', 'math');
    const g = gradeAttempt({ spec: m, answers: { 16: '_12', 17: '1_2' }, flags: {}, events: [] }, { answerKey: { 16: '12', 17: '102' }, points: {} });
    expect(g.results[15].verdict).toBe('correct');
    expect(g.results[16].verdict).toBe('wrong');
  });

  it('단답형 답은 앞자리 0을 무시한다', () => {
    const m = resolveSpec('y2028', 'math');
    const g = gradeAttempt({ spec: m, answers: { 16: '007' }, flags: {}, events: [] }, { answerKey: { 16: '7' }, points: {} });
    expect(g.results[15].verdict).toBe('correct');
  });
});

describe('보조 계산', () => {
  it('문항별 소요 시간은 첫 마킹 간격으로 추정한다', () => {
    const spent = estimateSpent([
      { t: 50, q: 1, v: '2', prev: null },
      { t: 130, q: 2, v: '1', prev: null },
      { t: 140, q: 1, v: '3', prev: '2' },
      { t: 400, q: 3, v: '5', prev: null },
    ]);
    expect(Object.fromEntries(spent)).toEqual({ 1: 50, 2: 80, 3: 270 });
  });

  it('랩 구간', () => {
    expect(lapSegments([{ t: 600, label: '독서' }, { t: 1500, label: '문학' }], 2000)).toEqual([
      { label: '독서', from: 0, to: 600 },
      { label: '문학', from: 600, to: 1500 },
      { label: '마지막 구간', from: 1500, to: 2000 },
    ]);
  });

  it('정답 문자열 붙여넣기', () => {
    expect(parseKeyString('13524', 5, [])).toEqual({ 1: '1', 2: '3', 3: '5', 4: '2', 5: '4' });
    expect(parseKeyString('1 2 3 12 007', 5, [4, 5])).toEqual({ 1: '1', 2: '2', 3: '3', 4: '12', 5: '7' });
    expect(parseKeyString('123', 4, [2])).toEqual({ 1: '1', 3: '2', 4: '3' });
  });
});
