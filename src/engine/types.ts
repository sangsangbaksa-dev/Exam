export type FormatId = 'y2028' | 'y2027';

export type SubjectId =
  | 'korean'
  | 'math'
  | 'english'
  | 'history'
  | 'social'
  | 'science'
  | 'inquiry1'
  | 'inquiry2'
  | 'language2'
  | 'custom';

export type GradingRule = 'relative' | 'english' | 'history' | 'language2' | 'none';

export interface Section {
  label: string;
  from: number;
  to: number;
}

/** 한 교시(과목)의 시험 형식. 오버라이드를 반영한 최종 값이다. */
export interface SubjectSpec {
  id: SubjectId;
  name: string;
  period: number;
  /** 수능 당일 시작 시각, 자정부터 분 */
  startMin: number;
  minutes: number;
  count: number;
  maxScore: number;
  /** 단답형 문항 번호 */
  shortAnswers: number[];
  /** 배점 선택지. 첫 값이 기본 배점이다. */
  pointOptions: number[];
  grading: GradingRule;
  sections: Section[];
  /** 듣기 문항 마지막 번호 (영어) */
  listeningTo?: number;
}

export interface SubjectOverride {
  name?: string;
  minutes?: number;
  count?: number;
  shortAnswers?: number[];
}

export type BlockKind = 'prep' | 'exam' | 'break';

export interface Block {
  id: string;
  kind: BlockKind;
  label: string;
  durationSec: number;
  /** 가상 수능 시계 기준 시작 시각(초, 자정부터) */
  clockStartSec: number;
  /** exam / prep 블록이 속한 시험 슬롯 */
  slot?: string;
}

export interface ExamSlot {
  key: string;
  spec: SubjectSpec;
  setId?: string;
  attemptId: string;
}

export interface SessionPlan {
  format: FormatId;
  mode: 'single' | 'full';
  blocks: Block[];
  slots: ExamSlot[];
}

export interface MarkEvent {
  /** 시험 시작 후 경과 초 */
  t: number;
  q: number;
  /** 새 값. null 이면 지움 */
  v: string | null;
  /** 이전 값 */
  prev: string | null;
  tape?: boolean;
}

export interface Lap {
  t: number;
  label: string;
}

export interface Leave {
  t: number;
  dur: number;
}

export interface SheetState {
  answers: Record<number, string>;
  flags: Record<number, boolean>;
  events: MarkEvent[];
  laps: Lap[];
  leaves: Leave[];
  tapeCount: number;
  /** 제출 시각(시험 경과 초). 없으면 시간 종료로 회수 */
  submittedAt?: number;
  locked: boolean;
}

export interface Attempt {
  id: string;
  sessionId: string;
  format: FormatId;
  subjectId: SubjectId;
  spec: SubjectSpec;
  setId?: string;
  title: string;
  startedAt: number;
  usedSec: number;
  strict: boolean;
  answers: Record<number, string>;
  flags: Record<number, boolean>;
  events: MarkEvent[];
  laps: Lap[];
  leaves: Leave[];
  tapeCount: number;
  manualScore?: number;
  manualGrade?: number;
  feedback: string;
  createdAt: number;
}

export interface ExamSet {
  id: string;
  title: string;
  subjectId: SubjectId;
  format: FormatId;
  count: number;
  shortAnswers: number[];
  answerKey: Record<number, string>;
  points: Record<number, number>;
  /** 원점수 등급컷: cuts[0] = 1등급 최저 점수 … cuts[7] = 8등급 */
  cuts?: number[];
  paperFileIds: string[];
  listeningFileId?: string;
  createdAt: number;
  updatedAt: number;
}

export type Cause = 'concept' | 'time' | 'careless' | 'marking' | 'guess' | 'reading';

export interface Note {
  id: string;
  attemptId: string;
  setId?: string;
  subjectId: SubjectId;
  subjectName: string;
  title: string;
  q: number;
  mine: string | null;
  correct: string | null;
  cause: Cause | null;
  memo: string;
  imageFileId?: string;
  /** 다음 복습일 (ms). 없으면 복습 완료 */
  dueAt?: number;
  stage: number;
  createdAt: number;
}

export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
}
