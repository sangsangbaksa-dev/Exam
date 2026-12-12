import type { Attempt, ExamSet, GradingRule, MarkEvent, SubjectSpec } from './types';

export type Verdict = 'correct' | 'wrong' | 'blank' | 'unknown';

export interface QuestionResult {
  q: number;
  mine: string | null;
  key: string | null;
  points: number;
  verdict: Verdict;
  guessed: boolean;
  /** 답을 바꾼 횟수 */
  changes: number;
  /** 처음 마킹한 답 */
  first: string | null;
  /** 처음 마킹한 시각 (시험 경과 초) */
  firstAt: number | null;
  /** 앞 문항 마킹 이후 이 문항에 쓴 것으로 추정한 시간 */
  spentSec: number | null;
}

export interface Grade {
  results: QuestionResult[];
  hasKey: boolean;
  score: number | null;
  maxScore: number;
  correct: number;
  wrong: number;
  blank: number;
  grade: number | null;
  /** 답을 바꿔서 틀린 문항 */
  changedToWrong: number[];
  /** 답을 바꿔서 맞힌 문항 */
  changedToRight: number[];
  guessedRight: number[];
  guessedWrong: number[];
}

export function normalizeAnswer(v: string | null | undefined): string | null {
  if (v == null) return null;
  // 단답형은 자리마다 '_'(빈칸)로 저장한다: "_12" → 12
  const s = String(v).trim().replace(/^_+/, '');
  if (!s) return null;
  if (/^\d+$/.test(s)) return String(Number(s));
  return s;
}

export function gradeAttempt(
  attempt: Pick<Attempt, 'answers' | 'flags' | 'events' | 'manualScore' | 'manualGrade'> & { spec: SubjectSpec },
  set?: Pick<ExamSet, 'answerKey' | 'points' | 'cuts'> | null,
): Grade {
  const spec = attempt.spec;
  const key = set?.answerKey ?? {};
  const keyCount = Object.values(key).filter((v) => normalizeAnswer(v) != null).length;
  const hasKey = keyCount > 0;
  const history = historyByQuestion(attempt.events);
  const spent = estimateSpent(attempt.events);
  const results: QuestionResult[] = [];
  for (let q = 1; q <= spec.count; q++) {
    const mine = normalizeAnswer(attempt.answers[q]);
    const k = normalizeAnswer(key[q]);
    const points = set?.points?.[q] ?? spec.pointOptions[0];
    let verdict: Verdict = 'unknown';
    if (k != null) verdict = mine == null ? 'blank' : mine === k ? 'correct' : 'wrong';
    else if (hasKey && mine == null) verdict = 'blank';
    const h = history.get(q);
    results.push({
      q,
      mine,
      key: k,
      points,
      verdict,
      guessed: !!attempt.flags[q],
      changes: h ? Math.max(0, h.values.length - 1) : 0,
      first: h?.values[0] ?? null,
      firstAt: h?.firstAt ?? null,
      spentSec: spent.get(q) ?? null,
    });
  }
  const correct = results.filter((r) => r.verdict === 'correct');
  const autoScore = hasKey ? round1(correct.reduce((a, r) => a + r.points, 0)) : null;
  const score = attempt.manualScore ?? autoScore;
  const graded = results.filter((r) => r.key != null);
  const changedToWrong = graded.filter((r) => r.changes > 0 && r.first === r.key && r.verdict !== 'correct').map((r) => r.q);
  const changedToRight = graded.filter((r) => r.changes > 0 && r.first !== r.key && r.verdict === 'correct').map((r) => r.q);
  const guessed = graded.filter((r) => r.guessed);
  return {
    results,
    hasKey,
    score,
    maxScore: spec.maxScore,
    correct: correct.length,
    wrong: results.filter((r) => r.verdict === 'wrong').length,
    blank: results.filter((r) => r.verdict === 'blank').length,
    grade: attempt.manualGrade ?? (score == null ? null : estimateGrade(spec.grading, score, set?.cuts)),
    changedToWrong,
    changedToRight,
    guessedRight: guessed.filter((r) => r.verdict === 'correct').map((r) => r.q),
    guessedWrong: guessed.filter((r) => r.verdict !== 'correct').map((r) => r.q),
  };
}

/** 절대평가 과목은 규칙대로, 상대평가 과목은 입력한 원점수 등급컷으로 등급을 낸다. */
export function estimateGrade(rule: GradingRule, score: number, cuts?: number[]): number | null {
  if (rule === 'english') {
    if (score >= 90) return 1;
    return clampGrade(Math.floor((90 - score - 0.0001) / 10) + 2);
  }
  if (rule === 'history' || rule === 'language2') {
    // 50점 만점, 40·35·30… (한국사) / 45·40·35… (제2외국어) 기준
    const top = rule === 'history' ? 40 : 45;
    if (score >= top) return 1;
    return clampGrade(Math.floor((top - score - 0.0001) / 5) + 2);
  }
  if (cuts && cuts.length) {
    for (let i = 0; i < cuts.length; i++) {
      if (Number.isFinite(cuts[i]) && score >= cuts[i]) return i + 1;
    }
    return Math.min(9, cuts.length + 1);
  }
  return null;
}

function clampGrade(g: number) {
  return Math.max(1, Math.min(9, g));
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

interface History {
  values: string[];
  firstAt: number;
}

/** 이 시간 안에 같은 문항을 다시 마킹하면 잘못 누른 것을 고친 것으로 본다 */
export const QUICK_FIX_SEC = 15;

function historyByQuestion(events: MarkEvent[]) {
  const map = new Map<number, History & { lastAt: number }>();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const v = normalizeAnswer(e.v);
    if (v == null || v.includes('_')) continue;
    const h = map.get(e.q);
    if (!h) {
      map.set(e.q, { values: [v], firstAt: e.t, lastAt: e.t });
      continue;
    }
    const last = h.values[h.values.length - 1];
    if (last === v) continue;
    if (e.t - h.lastAt < QUICK_FIX_SEC) h.values[h.values.length - 1] = v;
    else h.values.push(v);
    h.lastAt = e.t;
  }
  // 고친 끝에 처음 값으로 돌아온 경우 정리
  for (const h of map.values()) {
    const compact: string[] = [];
    for (const v of h.values) if (compact[compact.length - 1] !== v) compact.push(v);
    h.values = compact;
  }
  return map;
}

/**
 * 문항별 소요 시간 추정. 처음 마킹한 순서대로 앞 문항의 첫 마킹과의 간격을 그 문항에 쓴 시간으로 본다.
 * 단답형 자릿수를 나눠 마킹하는 경우도 있어 같은 문항의 연속 이벤트는 하나로 본다.
 */
export function estimateSpent(events: MarkEvent[]) {
  const firsts: { q: number; t: number }[] = [];
  const seen = new Set<number>();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.v == null || seen.has(e.q)) continue;
    seen.add(e.q);
    firsts.push({ q: e.q, t: e.t });
  }
  const out = new Map<number, number>();
  let prev = 0;
  for (const f of firsts) {
    out.set(f.q, Math.max(0, f.t - prev));
    prev = f.t;
  }
  return out;
}

/** 랩 사이 구간 길이 */
export function lapSegments(laps: { t: number; label: string }[], endSec: number) {
  const sorted = [...laps].sort((a, b) => a.t - b.t);
  const segs: { label: string; from: number; to: number }[] = [];
  let prev = 0;
  sorted.forEach((l) => {
    segs.push({ label: l.label, from: prev, to: l.t });
    prev = l.t;
  });
  if (endSec > prev + 1) segs.push({ label: '마지막 구간', from: prev, to: endSec });
  return segs;
}

/** "13524 21..." 같은 문자열을 답안 표로 바꾼다. 공백·쉼표로 구분된 토큰이 있으면 토큰 단위로, 아니면 한 글자씩 읽는다. */
export function parseKeyString(text: string, count: number, shortAnswers: number[]): Record<number, string> {
  const trimmed = text.trim();
  const out: Record<number, string> = {};
  if (!trimmed) return out;
  const tokens = /[\s,/|]/.test(trimmed) ? trimmed.split(/[\s,/|]+/).filter(Boolean) : null;
  if (tokens) {
    tokens.slice(0, count).forEach((t, i) => {
      const v = normalizeAnswer(t.replace(/[^\d]/g, ''));
      if (v != null) out[i + 1] = v;
    });
    return out;
  }
  // 붙여 쓴 문자열: 객관식은 한 글자, 단답형이 섞이면 읽을 수 없으므로 객관식만 채운다
  const digits = trimmed.replace(/[^\d]/g, '');
  let q = 1;
  for (const ch of digits) {
    while (q <= count && shortAnswers.includes(q)) q++;
    if (q > count) break;
    out[q] = ch;
    q++;
  }
  return out;
}
