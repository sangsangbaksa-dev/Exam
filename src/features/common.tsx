import { useEffect, useState } from 'react';
import type { Settings } from '../app/settings';
import { useSettings } from '../app/settings';
import { resolveSpec, subjectsFor, SUBJECT_TONE } from '../engine/subjects';
import type { FormatId, SubjectId, SubjectOverride, SubjectSpec } from '../engine/types';
import { now } from '../lib/clock';

export function nameOverride(id: SubjectId, names: Settings['names']): string | undefined {
  if (id === 'inquiry1' || id === 'inquiry2' || id === 'language2') return names[id]?.trim() || undefined;
  return undefined;
}

export function specFor(format: FormatId, id: SubjectId, names: Settings['names'], o: SubjectOverride = {}): SubjectSpec {
  return resolveSpec(format, id, { name: nameOverride(id, names), ...o });
}

export function useSubjects() {
  const format = useSettings((s) => s.format);
  const names = useSettings((s) => s.names);
  return subjectsFor(format).map((s) => specFor(format, s.id, names));
}

export function SubjectDot({ id }: { id: SubjectId }) {
  return <span className="dot" style={{ background: SUBJECT_TONE[id] }} aria-hidden="true" />;
}

export function daysUntil(dateStr: string, from = Date.now()) {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d).getTime();
  const today = new Date(from);
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / 86400000);
}

export function fmtDate(ms: number, withTime = false) {
  const d = new Date(ms);
  const date = `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  if (!withTime) return date;
  return `${date} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fmtScore(n: number | null | undefined) {
  if (n == null) return '–';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** 매 interval ms 마다 앱 시계 값 */
export function useNow(interval = 1000) {
  const [t, setT] = useState(now());
  useEffect(() => {
    const id = window.setInterval(() => setT(now()), interval);
    return () => window.clearInterval(id);
  }, [interval]);
  return t;
}

export const CAUSE_LABELS = {
  concept: '개념 부족',
  reading: '문제 잘못 읽음',
  careless: '계산·단순 실수',
  time: '시간 부족',
  marking: '마킹 실수',
  guess: '찍음',
} as const;
