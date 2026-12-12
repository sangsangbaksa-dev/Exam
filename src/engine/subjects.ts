import type { FormatId, SubjectId, SubjectOverride, SubjectSpec } from './types';

const hm = (h: number, m: number) => h * 60 + m;
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const FORMATS: Record<FormatId, { name: string; detail: string }> = {
  y2028: {
    name: '2028학년도 체제',
    detail: '선택과목 없음 · 통합사회/통합과학 각 25문항 40분',
  },
  y2027: {
    name: '2027학년도 이전 체제',
    detail: '국어·수학 선택과목 · 탐구 2과목 각 20문항 30분',
  },
};

/** 수학 단답형: 2027 이전은 16–22, 29–30. 2028도 단답형 9문항이라 같은 자리를 기본값으로 둔다. */
const MATH_SHORT = [...range(16, 22), 29, 30];

const BASE: Record<FormatId, SubjectSpec[]> = {
  y2028: [
    {
      id: 'korean', name: '국어', period: 1, startMin: hm(8, 40), minutes: 80, count: 45, maxScore: 100,
      shortAnswers: [], pointOptions: [2, 3], grading: 'relative', sections: [],
    },
    {
      id: 'math', name: '수학', period: 2, startMin: hm(10, 30), minutes: 100, count: 30, maxScore: 100,
      shortAnswers: MATH_SHORT, pointOptions: [3, 2, 4], grading: 'relative', sections: [],
    },
    {
      id: 'english', name: '영어', period: 3, startMin: hm(13, 10), minutes: 70, count: 45, maxScore: 100,
      shortAnswers: [], pointOptions: [2, 3], grading: 'english',
      sections: [{ label: '듣기', from: 1, to: 17 }, { label: '읽기', from: 18, to: 45 }], listeningTo: 17,
    },
    {
      id: 'history', name: '한국사', period: 4, startMin: hm(14, 50), minutes: 30, count: 20, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 3], grading: 'history', sections: [],
    },
    {
      id: 'social', name: '통합사회', period: 4, startMin: hm(15, 35), minutes: 40, count: 25, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 1.5, 2.5], grading: 'relative', sections: [],
    },
    {
      id: 'science', name: '통합과학', period: 4, startMin: hm(16, 30), minutes: 40, count: 25, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 1.5, 2.5], grading: 'relative', sections: [],
    },
    {
      id: 'language2', name: '제2외국어/한문', period: 5, startMin: hm(17, 35), minutes: 30, count: 20, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 3], grading: 'language2', sections: [],
    },
  ],
  y2027: [
    {
      id: 'korean', name: '국어', period: 1, startMin: hm(8, 40), minutes: 80, count: 45, maxScore: 100,
      shortAnswers: [], pointOptions: [2, 3], grading: 'relative',
      sections: [{ label: '공통', from: 1, to: 34 }, { label: '선택', from: 35, to: 45 }],
    },
    {
      id: 'math', name: '수학', period: 2, startMin: hm(10, 30), minutes: 100, count: 30, maxScore: 100,
      shortAnswers: MATH_SHORT, pointOptions: [3, 2, 4], grading: 'relative',
      sections: [{ label: '공통', from: 1, to: 22 }, { label: '선택', from: 23, to: 30 }],
    },
    {
      id: 'english', name: '영어', period: 3, startMin: hm(13, 10), minutes: 70, count: 45, maxScore: 100,
      shortAnswers: [], pointOptions: [2, 3], grading: 'english',
      sections: [{ label: '듣기', from: 1, to: 17 }, { label: '읽기', from: 18, to: 45 }], listeningTo: 17,
    },
    {
      id: 'history', name: '한국사', period: 4, startMin: hm(14, 50), minutes: 30, count: 20, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 3], grading: 'history', sections: [],
    },
    {
      id: 'inquiry1', name: '탐구 제1선택', period: 4, startMin: hm(15, 35), minutes: 30, count: 20, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 3], grading: 'relative', sections: [],
    },
    {
      id: 'inquiry2', name: '탐구 제2선택', period: 4, startMin: hm(16, 7), minutes: 30, count: 20, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 3], grading: 'relative', sections: [],
    },
    {
      id: 'language2', name: '제2외국어/한문', period: 5, startMin: hm(17, 5), minutes: 40, count: 30, maxScore: 50,
      shortAnswers: [], pointOptions: [2, 3], grading: 'language2', sections: [],
    },
  ],
};

export const CUSTOM_BASE: SubjectSpec = {
  id: 'custom', name: '직접 설정', period: 0, startMin: hm(9, 0), minutes: 50, count: 20, maxScore: 100,
  shortAnswers: [], pointOptions: [5, 2, 3, 4], grading: 'none', sections: [],
};

export function subjectsFor(format: FormatId): SubjectSpec[] {
  return BASE[format];
}

export function baseSpec(format: FormatId, id: SubjectId): SubjectSpec {
  if (id === 'custom') return CUSTOM_BASE;
  const spec = BASE[format].find((s) => s.id === id);
  if (spec) return spec;
  // 다른 체제의 과목 ID가 들어오면 같은 교시의 과목으로 대신한다.
  const fallback: Partial<Record<SubjectId, SubjectId>> = {
    social: 'inquiry1', science: 'inquiry2', inquiry1: 'social', inquiry2: 'science',
  };
  const alt = fallback[id];
  return BASE[format].find((s) => s.id === alt) ?? CUSTOM_BASE;
}

export function resolveSpec(format: FormatId, id: SubjectId, o: SubjectOverride = {}): SubjectSpec {
  const base = baseSpec(format, id);
  const count = clampInt(o.count ?? base.count, 1, 60);
  const minutes = clampInt(o.minutes ?? base.minutes, 1, 300);
  const shortAnswers = (o.shortAnswers ?? base.shortAnswers).filter((n) => n >= 1 && n <= count);
  const sameShape = count === base.count;
  return {
    ...base,
    name: o.name?.trim() || base.name,
    minutes,
    count,
    shortAnswers,
    sections: sameShape ? base.sections : [],
    listeningTo: sameShape ? base.listeningTo : undefined,
    // 문항 수가 바뀐 하프 모의고사는 만점이 달라진다
    maxScore: sameShape ? base.maxScore : base.grading === 'none' ? count * 5 : Math.round((base.maxScore * count) / base.count),
    grading: sameShape ? base.grading : 'none',
  };
}

export function defaultPoints(spec: SubjectSpec): Record<number, number> {
  const out: Record<number, number> = {};
  const base = spec.pointOptions[0];
  for (let q = 1; q <= spec.count; q++) out[q] = base;
  return out;
}

export function isShort(spec: { shortAnswers: number[] }, q: number) {
  return spec.shortAnswers.includes(q);
}

export function clampInt(v: number, min: number, max: number) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function formatClock(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 다음 수능일. 2028학년도는 2027-11-18로 발표되었다. */
export const DEFAULT_DDAY = '2027-11-18';

export const SUBJECT_TONE: Record<SubjectId, string> = {
  korean: '#2F5D8A',
  math: '#B5473A',
  english: '#3D7A55',
  history: '#7A5A2F',
  social: '#6B4C8A',
  science: '#2F7A7A',
  inquiry1: '#6B4C8A',
  inquiry2: '#2F7A7A',
  language2: '#8A4C6B',
  custom: '#5B6068',
};
