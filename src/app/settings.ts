import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ALL_NOISES, type BellStyle, type NoiseKind, type NoiseLevel } from '../audio/engine';
import { DEFAULT_DDAY } from '../engine/subjects';
import type { FormatId } from '../engine/types';

export interface Settings {
  format: FormatId;
  dday: string;
  candidateName: string;
  bellStyle: BellStyle;
  announce: boolean;
  noiseLevel: NoiseLevel;
  noises: NoiseKind[];
  roomTone: boolean;
  volumes: { bell: number; noise: number; room: number };
  /** 시계에 수능 당일 시각을 보여줄지, 지금 시각을 보여줄지 */
  clockMode: 'exam' | 'real';
  /** 남은 시간 숫자를 숨기고 아날로그 시계만 보기 */
  hideDigits: boolean;
  strict: boolean;
  withPrep: boolean;
  names: { inquiry1: string; inquiry2: string; language2: string };
  breakNoise: boolean;
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
}

export const DEFAULT_SETTINGS: Settings = {
  format: 'y2028',
  dday: DEFAULT_DDAY,
  candidateName: '',
  bellStyle: 'chime',
  announce: true,
  noiseLevel: 'normal',
  noises: ALL_NOISES,
  roomTone: true,
  volumes: { bell: 0.9, noise: 0.7, room: 0.5 },
  clockMode: 'exam',
  hideDigits: false,
  strict: true,
  withPrep: true,
  names: { inquiry1: '', inquiry2: '', language2: '' },
  breakNoise: false,
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
    }),
    { name: 'bonryeong:settings', version: 1 },
  ),
);
