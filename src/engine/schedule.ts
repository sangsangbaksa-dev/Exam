import type { Block, ExamSlot, FormatId, SessionPlan, SubjectSpec } from './types';

export interface PlanInput {
  format: FormatId;
  mode: 'single' | 'full';
  exams: { spec: SubjectSpec; setId?: string; attemptId: string }[];
  /** 단일 응시에서 10분 준비 시간(예비령·준비령)을 넣을지 */
  withPrep: boolean;
}

const PREP_MIN = 10;

export function buildPlan(input: PlanInput): SessionPlan {
  const slots: ExamSlot[] = input.exams.map((e, i) => ({
    key: `s${i}`,
    spec: e.spec,
    setId: e.setId,
    attemptId: e.attemptId,
  }));
  const blocks: Block[] = [];
  slots.forEach((slot, i) => {
    const startSec = slot.spec.startMin * 60;
    let prepSec = 0;
    if (input.mode === 'full' && i > 0) {
      const prev = slots[i - 1].spec;
      const prevEnd = (prev.startMin + prev.minutes) * 60;
      const gap = Math.max(0, startSec - prevEnd);
      prepSec = Math.min(PREP_MIN * 60, gap);
      const breakSec = gap - prepSec;
      if (breakSec > 0) {
        blocks.push({
          id: `b${i}`,
          kind: 'break',
          label: breakLabel(prevEnd, breakSec),
          durationSec: breakSec,
          clockStartSec: prevEnd,
        });
      }
    } else if (input.withPrep || input.mode === 'full') {
      prepSec = PREP_MIN * 60;
    }
    if (prepSec > 0) {
      blocks.push({
        id: `p${i}`,
        kind: 'prep',
        label: `${slot.spec.name} 준비`,
        durationSec: prepSec,
        clockStartSec: startSec - prepSec,
        slot: slot.key,
      });
    }
    blocks.push({
      id: `e${i}`,
      kind: 'exam',
      label: slot.spec.name,
      durationSec: slot.spec.minutes * 60,
      clockStartSec: startSec,
      slot: slot.key,
    });
  });
  return { format: input.format, mode: input.mode, blocks, slots };
}

function breakLabel(startSec: number, durSec: number) {
  const startMin = startSec / 60;
  if (durSec >= 40 * 60 && startMin >= 11 * 60 && startMin <= 13 * 60) return '점심시간';
  if (durSec <= 5 * 60) return '답안지 회수';
  return '쉬는 시간';
}

export function totalSec(plan: SessionPlan) {
  return plan.blocks.reduce((a, b) => a + b.durationSec, 0);
}

export interface Position {
  index: number;
  block: Block | null;
  /** 블록 안에서 경과한 초 */
  inBlock: number;
  /** 블록에서 남은 초 */
  remaining: number;
  /** 가상 수능 시계 (초, 자정부터) */
  clockSec: number;
  done: boolean;
}

export function positionAt(plan: SessionPlan, elapsedSec: number): Position {
  let acc = 0;
  const t = Math.max(0, elapsedSec);
  for (let i = 0; i < plan.blocks.length; i++) {
    const b = plan.blocks[i];
    if (t < acc + b.durationSec) {
      const inBlock = t - acc;
      return { index: i, block: b, inBlock, remaining: b.durationSec - inBlock, clockSec: b.clockStartSec + inBlock, done: false };
    }
    acc += b.durationSec;
  }
  const last = plan.blocks[plan.blocks.length - 1];
  return {
    index: plan.blocks.length,
    block: null,
    inBlock: 0,
    remaining: 0,
    clockSec: last ? last.clockStartSec + last.durationSec : 0,
    done: true,
  };
}

export function blockStart(plan: SessionPlan, index: number) {
  let acc = 0;
  for (let i = 0; i < index && i < plan.blocks.length; i++) acc += plan.blocks[i].durationSec;
  return acc;
}

export type CueKind = 'yebi' | 'junbi' | 'start' | 'ten' | 'five' | 'end' | 'listening';

export interface Cue {
  at: number;
  kind: CueKind;
  block: number;
  slot?: string;
}

/** 세션 전체의 타종·안내 시점을 경과 초 기준으로 만든다. */
export function cuesFor(plan: SessionPlan): Cue[] {
  const cues: Cue[] = [];
  let acc = 0;
  plan.blocks.forEach((b, i) => {
    if (b.kind === 'prep') {
      const end = acc + b.durationSec;
      if (b.durationSec >= 10 * 60) cues.push({ at: end - 600, kind: 'yebi', block: i, slot: b.slot });
      if (b.durationSec >= 5 * 60) cues.push({ at: end - 300, kind: 'junbi', block: i, slot: b.slot });
    }
    if (b.kind === 'exam') {
      cues.push({ at: acc, kind: 'start', block: i, slot: b.slot });
      if (b.durationSec > 20 * 60) cues.push({ at: acc + b.durationSec - 600, kind: 'ten', block: i, slot: b.slot });
      else if (b.durationSec > 8 * 60) cues.push({ at: acc + b.durationSec - 300, kind: 'five', block: i, slot: b.slot });
      cues.push({ at: acc + b.durationSec, kind: 'end', block: i, slot: b.slot });
    }
    acc += b.durationSec;
  });
  return cues.sort((a, b) => a.at - b.at);
}

export function fmtDuration(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function fmtMinutes(sec: number) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

export function fmtClockSec(sec: number) {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600) % 24;
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
