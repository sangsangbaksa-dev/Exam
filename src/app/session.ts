import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { blockStart, cuesFor, positionAt, totalSec, type Cue } from '../engine/schedule';
import type { Attempt, SessionPlan, SheetState } from '../engine/types';
import { uid } from '../lib/db';
import { useLibrary } from './library';

export interface ActiveSession {
  id: string;
  plan: SessionPlan;
  strict: boolean;
  /** 경과 0초가 되는 실제 시각(ms). 미래면 입실 대기 */
  startedAt: number;
  pausedAccum: number;
  pausedAt: number | null;
  skipAccum: number;
  sheets: Record<string, SheetState>;
  titles: Record<string, string>;
  finalized: string[];
  cueCursor: number;
  leaveStart: number | null;
  ended: boolean;
  createdAt: number;
}

export interface StartInput {
  plan: SessionPlan;
  strict: boolean;
  titles: Record<string, string>;
  startAt?: number;
}

interface SessionStore {
  session: ActiveSession | null;
  start: (input: StartInput, now: number) => void;
  tick: (now: number) => Cue[];
  mark: (slot: string, q: number, v: string | null, now: number, tape?: boolean) => void;
  flag: (slot: string, q: number) => void;
  lap: (slot: string, label: string, now: number) => void;
  renameLap: (slot: string, index: number, label: string) => void;
  pause: (now: number) => void;
  resume: (now: number) => void;
  skip: (now: number) => void;
  submit: (slot: string, now: number) => void;
  leave: (hidden: boolean, now: number) => void;
  abandon: (save: boolean, now: number) => Promise<void>;
  close: () => void;
}

export function elapsedOf(s: ActiveSession, now: number) {
  const paused = s.pausedAccum + (s.pausedAt != null ? now - s.pausedAt : 0);
  return (now - s.startedAt - paused) / 1000 + s.skipAccum;
}

const emptySheet = (): SheetState => ({
  answers: {},
  flags: {},
  events: [],
  laps: [],
  leaves: [],
  tapeCount: 0,
  locked: false,
});

/** 시험 블록 안에서의 경과 초 (블록 밖이면 null) */
function examTime(s: ActiveSession, slot: string, now: number) {
  const e = elapsedOf(s, now);
  const idx = s.plan.blocks.findIndex((b) => b.kind === 'exam' && b.slot === slot);
  if (idx === -1) return null;
  const start = blockStart(s.plan, idx);
  const t = e - start;
  if (t < 0 || t > s.plan.blocks[idx].durationSec) return null;
  return Math.round(t * 10) / 10;
}

const cueCache = new WeakMap<SessionPlan, Cue[]>();
function cues(plan: SessionPlan) {
  let c = cueCache.get(plan);
  if (!c) {
    c = cuesFor(plan);
    cueCache.set(plan, c);
  }
  return c;
}

export const useSession = create<SessionStore>()(
  persist(
    (set, get) => {
      const update = (fn: (s: ActiveSession) => ActiveSession | void) => {
        const s = get().session;
        if (!s) return;
        const copy = structuredClone(s);
        const next = fn(copy) ?? copy;
        set({ session: next });
      };

      const updateSheet = (slot: string, fn: (sh: SheetState, s: ActiveSession) => void) =>
        update((s) => {
          const sh = s.sheets[slot];
          if (!sh) return;
          fn(sh, s);
        });

      async function finalize(slot: string, usedSec: number) {
        const s = get().session;
        if (!s || s.finalized.includes(slot)) return;
        const def = s.plan.slots.find((x) => x.key === slot);
        if (!def) return;
        const sheet = s.sheets[slot];
        update((x) => {
          x.finalized.push(slot);
          x.sheets[slot].locked = true;
          // 화면을 떠난 채로 시험이 끝났다면 그때까지를 이탈로 기록
          if (x.leaveStart != null) {
            x.sheets[slot].leaves.push({ t: x.leaveStart, dur: Math.max(0, usedSec - x.leaveStart) });
            x.leaveStart = null;
          }
        });
        const fresh = get().session!.sheets[slot] ?? sheet;
        const attempt: Attempt = {
          id: def.attemptId,
          sessionId: s.id,
          format: s.plan.format,
          subjectId: def.spec.id,
          spec: def.spec,
          setId: def.setId,
          title: s.titles[slot] || `${def.spec.name} 실전 연습`,
          startedAt: Date.now() - Math.round(usedSec) * 1000,
          usedSec: Math.round(usedSec),
          strict: s.strict,
          answers: fresh.answers,
          flags: fresh.flags,
          events: fresh.events,
          laps: fresh.laps,
          leaves: fresh.leaves,
          tapeCount: fresh.tapeCount,
          feedback: '',
          createdAt: Date.now(),
        };
        await useLibrary.getState().saveAttempt(attempt);
      }

      function advanceTo(s: ActiveSession, e: number) {
        const list = cues(s.plan);
        while (s.cueCursor < list.length && (list[s.cueCursor].at < e || (list[s.cueCursor].at === e && list[s.cueCursor].kind !== 'start'))) {
          s.cueCursor++;
        }
      }

      return {
        session: null,

        start(input, now) {
          const sheets: Record<string, SheetState> = {};
          input.plan.slots.forEach((sl) => (sheets[sl.key] = emptySheet()));
          set({
            session: {
              id: uid('ses'),
              plan: input.plan,
              strict: input.strict,
              startedAt: input.startAt ?? now,
              pausedAccum: 0,
              pausedAt: null,
              skipAccum: 0,
              sheets,
              titles: input.titles,
              finalized: [],
              cueCursor: 0,
              leaveStart: null,
              ended: false,
              createdAt: Date.now(),
            },
          });
        },

        tick(now) {
          const s = get().session;
          if (!s || s.ended || s.pausedAt != null) return [];
          const e = elapsedOf(s, now);
          if (e < 0) return [];
          // 끝난 시험 블록은 답안지를 걷는다
          let acc = 0;
          for (const b of s.plan.blocks) {
            acc += b.durationSec;
            if (b.kind === 'exam' && b.slot && acc <= e && !s.finalized.includes(b.slot)) {
              const sh = s.sheets[b.slot];
              void finalize(b.slot, sh?.submittedAt ?? b.durationSec);
            }
          }
          const list = cues(s.plan);
          const fire: Cue[] = [];
          let cursor = s.cueCursor;
          while (cursor < list.length && list[cursor].at <= e) {
            // 오래 자리를 비웠다 돌아오면 지난 타종은 조용히 넘긴다
            if (e - list[cursor].at < 5) fire.push(list[cursor]);
            cursor++;
          }
          const ended = e >= totalSec(s.plan);
          if (cursor !== s.cueCursor || ended) {
            update((x) => {
              x.cueCursor = cursor;
              if (ended) x.ended = true;
            });
          }
          return fire;
        },

        mark(slot, q, v, now, tape) {
          const s = get().session;
          if (!s) return;
          const t = examTime(s, slot, now);
          if (t == null) return;
          updateSheet(slot, (sh) => {
            if (sh.locked) return;
            const prev = sh.answers[q] ?? null;
            if (prev === v) return;
            if (v == null) delete sh.answers[q];
            else sh.answers[q] = v;
            sh.events.push({ t, q, v, prev, ...(tape ? { tape: true } : {}) });
            if (tape) sh.tapeCount++;
          });
        },

        flag(slot, q) {
          updateSheet(slot, (sh) => {
            if (sh.locked) return;
            if (sh.flags[q]) delete sh.flags[q];
            else sh.flags[q] = true;
          });
        },

        lap(slot, label, now) {
          const s = get().session;
          if (!s) return;
          const t = examTime(s, slot, now);
          if (t == null) return;
          updateSheet(slot, (sh) => {
            if (sh.locked) return;
            sh.laps.push({ t, label });
          });
        },

        renameLap(slot, index, label) {
          updateSheet(slot, (sh) => {
            if (sh.laps[index]) sh.laps[index].label = label;
          });
        },

        pause(now) {
          update((s) => {
            if (s.strict || s.pausedAt != null) return;
            s.pausedAt = now;
          });
        },

        resume(now) {
          update((s) => {
            if (s.pausedAt == null) return;
            s.pausedAccum += now - s.pausedAt;
            s.pausedAt = null;
          });
        },

        skip(now) {
          update((s) => {
            const e = elapsedOf(s, now);
            if (e < 0) {
              // 입실 대기 중 바로 시작
              s.startedAt = now;
              return;
            }
            const pos = positionAt(s.plan, e);
            if (!pos.block || pos.block.kind === 'exam') return;
            s.skipAccum += pos.remaining;
            advanceTo(s, e + pos.remaining);
          });
        },

        submit(slot, now) {
          const s = get().session;
          if (!s) return;
          const t = examTime(s, slot, now);
          update((x) => {
            const sh = x.sheets[slot];
            if (!sh || sh.locked) return;
            sh.submittedAt = t ?? undefined;
            sh.locked = true;
            const e = elapsedOf(x, now);
            const pos = positionAt(x.plan, e);
            if (pos.block?.kind === 'exam' && pos.block.slot === slot) {
              x.skipAccum += pos.remaining;
              advanceTo(x, e + pos.remaining);
            }
          });
          get().tick(now);
        },

        leave(hidden, now) {
          const s = get().session;
          if (!s || s.ended) return;
          const e = elapsedOf(s, now);
          const pos = positionAt(s.plan, e);
          if (!pos.block || pos.block.kind !== 'exam' || !pos.block.slot) return;
          const slot = pos.block.slot;
          if (s.sheets[slot]?.locked) return;
          update((x) => {
            if (hidden) {
              if (x.leaveStart == null) x.leaveStart = Math.round(pos.inBlock);
            } else if (x.leaveStart != null) {
              const dur = Math.round(pos.inBlock - x.leaveStart);
              if (dur >= 1) x.sheets[slot].leaves.push({ t: x.leaveStart, dur });
              x.leaveStart = null;
            }
          });
        },

        async abandon(save, now) {
          const s = get().session;
          if (!s) return;
          if (save) {
            const e = elapsedOf(s, now);
            const pos = positionAt(s.plan, e);
            if (pos.block?.kind === 'exam' && pos.block.slot && !s.finalized.includes(pos.block.slot)) {
              const slot = pos.block.slot;
              update((x) => {
                x.sheets[slot].submittedAt = Math.round(pos.inBlock);
              });
              await finalize(slot, pos.inBlock);
            }
          }
          set({ session: null });
        },

        close() {
          set({ session: null });
        },
      };
    },
    { name: 'bonryeong:session', version: 1 },
  ),
);
