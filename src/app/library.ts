import { create } from 'zustand';
import { db, uid } from '../lib/db';
import type { Attempt, ExamSet, Note, SubjectSpec } from '../engine/types';
import { gradeAttempt, type Grade } from '../engine/grading';
import { defaultPoints } from '../engine/subjects';

interface Library {
  ready: boolean;
  sets: ExamSet[];
  attempts: Attempt[];
  notes: Note[];
  load: () => Promise<void>;
  saveSet: (s: ExamSet) => Promise<void>;
  deleteSet: (id: string) => Promise<void>;
  saveAttempt: (a: Attempt) => Promise<void>;
  deleteAttempt: (id: string) => Promise<void>;
  saveNote: (n: Note) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
}

const byDate = <T extends { createdAt: number }>(a: T, b: T) => b.createdAt - a.createdAt;

export const useLibrary = create<Library>()((set, get) => ({
  ready: false,
  sets: [],
  attempts: [],
  notes: [],
  async load() {
    const [sets, attempts, notes] = await Promise.all([db.all('sets'), db.all('attempts'), db.all('notes')]);
    set({ ready: true, sets: sets.sort(byDate), attempts: attempts.sort(byDate), notes: notes.sort(byDate) });
  },
  async saveSet(s) {
    const next = { ...s, updatedAt: Date.now() };
    await db.put('sets', next);
    set({ sets: upsert(get().sets, next) });
  },
  async deleteSet(id) {
    const s = get().sets.find((x) => x.id === id);
    await db.delete('sets', id);
    if (s) {
      // 다른 시험지가 쓰지 않는 파일만 지운다
      const used = new Set(get().sets.filter((x) => x.id !== id).flatMap((x) => [...x.paperFileIds, x.listeningFileId]));
      for (const f of [...s.paperFileIds, s.listeningFileId]) if (f && !used.has(f)) await db.delete('files', f);
    }
    set({ sets: get().sets.filter((x) => x.id !== id) });
  },
  async saveAttempt(a) {
    await db.put('attempts', a);
    set({ attempts: upsert(get().attempts, a) });
  },
  async deleteAttempt(id) {
    await db.delete('attempts', id);
    await db.delete('ink', id);
    const notes = get().notes.filter((n) => n.attemptId === id);
    for (const n of notes) await db.delete('notes', n.id);
    set({ attempts: get().attempts.filter((x) => x.id !== id), notes: get().notes.filter((n) => n.attemptId !== id) });
  },
  async saveNote(n) {
    await db.put('notes', n);
    set({ notes: upsert(get().notes, n) });
  },
  async deleteNote(id) {
    const n = get().notes.find((x) => x.id === id);
    await db.delete('notes', id);
    if (n?.imageFileId) await db.delete('files', n.imageFileId);
    set({ notes: get().notes.filter((x) => x.id !== id) });
  },
}));

function upsert<T extends { id: string; createdAt: number }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id);
  const next = i === -1 ? [item, ...list] : list.map((x) => (x.id === item.id ? item : x));
  return next.sort(byDate);
}

export function newSet(spec: SubjectSpec, format: ExamSet['format'], title: string): ExamSet {
  return {
    id: uid('set'),
    title,
    subjectId: spec.id,
    format,
    count: spec.count,
    shortAnswers: spec.shortAnswers,
    answerKey: {},
    points: defaultPoints(spec),
    paperFileIds: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function gradeOf(a: Attempt, sets: ExamSet[]): Grade {
  const s = a.setId ? sets.find((x) => x.id === a.setId) : undefined;
  return gradeAttempt(a, s ?? null);
}

/** 간격 반복: 1일 → 3일 → 7일 → 14일 → 30일 뒤 다시 */
export const REVIEW_STEPS = [1, 3, 7, 14, 30];

export function nextDue(stage: number, from = Date.now()) {
  if (stage >= REVIEW_STEPS.length) return undefined;
  const d = new Date(from);
  d.setHours(4, 0, 0, 0);
  return d.getTime() + REVIEW_STEPS[stage] * 86400000;
}
