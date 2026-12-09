import { useEffect, useRef, useState } from 'react';
import { audio } from '../../audio/engine';
import { useLibrary } from '../../app/library';
import { elapsedOf, useSession, type ActiveSession } from '../../app/session';
import { useSettings } from '../../app/settings';
import { positionAt, type Cue, type Position } from '../../engine/schedule';
import { now } from '../../lib/clock';
import { db } from '../../lib/db';

export interface Live {
  t: number;
  elapsed: number;
  pos: Position;
}

/** 시험장 심장박동: 시간 흐름, 타종, 소음, 듣기 음원, 화면 이탈 감지 */
export function useExamLoop(session: ActiveSession): Live {
  const [live, setLive] = useState<Live>(() => snapshot(session));
  const settings = useSettings();
  const s = useRef(session);
  s.current = session;
  const lastKind = useRef<string | null>(null);

  // 소리 설정 반영
  useEffect(() => {
    audio.setVolumes(settings.volumes);
    audio.setNoise(settings.noiseLevel, settings.noises);
  }, [settings.volumes, settings.noiseLevel, settings.noises]);

  // 박동
  useEffect(() => {
    audio.unlock();
    const beat = () => {
      const t = now();
      const cues = useSession.getState().tick(t);
      for (const c of cues) fire(c, s.current);
      setLive(snapshot(useSession.getState().session ?? s.current, t));
    };
    beat();
    const id = window.setInterval(beat, 250);
    return () => window.clearInterval(id);
  }, []);

  // 블록에 따라 소음 켜고 끄기
  const kind = session.pausedAt != null ? 'paused' : session.ended ? 'ended' : live.elapsed < 0 ? 'waiting' : live.pos.block?.kind ?? 'ended';
  const roomOn = settings.roomTone;
  const breakNoise = settings.breakNoise;
  useEffect(() => {
    const k = kind;
    const wantRoom = roomOn && (k === 'exam' || k === 'prep' || (k === 'break' && breakNoise));
    const wantRandom = k === 'exam' || (k === 'break' && breakNoise);
    if (wantRoom) audio.startRoom();
    else audio.stopRoom();
    if (wantRandom) audio.startRandom();
    else audio.stopRandom();
    if (k === 'paused') audio.pauseListening(true);
    if (lastKind.current === 'paused' && k === 'exam') audio.pauseListening(false);
    if (k !== 'exam' && k !== 'paused') audio.stopListening();
    lastKind.current = k;
  }, [kind, roomOn, breakNoise]);

  // 새로고침 뒤 듣기 평가 중이면 이어서 재생
  useEffect(() => {
    const pos = positionAt(session.plan, elapsedOf(session, now()));
    if (pos.block?.kind !== 'exam' || session.pausedAt != null) return;
    const slot = session.plan.slots.find((x) => x.key === pos.block!.slot);
    void playListeningFor(slot?.setId, pos.inBlock);
    // 마운트 때만
  }, []);

  // 화면 이탈
  useEffect(() => {
    const onVis = () => useSession.getState().leave(document.hidden, now());
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // 화면 꺼짐 방지
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const request = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
        if (nav.wakeLock && !document.hidden) lock = await nav.wakeLock.request('screen');
      } catch {
        /* 지원하지 않음 */
      }
    };
    void request();
    const onVis = () => !document.hidden && void request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  useEffect(() => () => audio.stopAll(), []);

  return live;
}

function snapshot(session: ActiveSession, t = now()): Live {
  const elapsed = elapsedOf(session, t);
  return { t, elapsed, pos: positionAt(session.plan, elapsed) };
}

const LINES: Record<Cue['kind'], (name: string) => string> = {
  yebi: () => '예비령입니다. 답안지를 받으면 성명과 수험번호를 정확히 적으십시오.',
  junbi: () => '준비령입니다. 문제지를 받으십시오. 시험이 시작될 때까지 문제지를 넘기지 마십시오.',
  start: (n) => `지금부터 ${n} 시험을 시작합니다.`,
  ten: () => '시험 종료 10분 전입니다.',
  five: () => '시험 종료 5분 전입니다.',
  end: () => '시험이 끝났습니다. 필기구를 내려놓고 답안지를 제출하십시오.',
  listening: () => '',
};

function fire(cue: Cue, session: ActiveSession) {
  const { bellStyle, announce } = useSettings.getState();
  const slot = session.plan.slots.find((x) => x.key === cue.slot);
  const name = slot?.spec.name ?? '';
  const bell = cue.kind === 'start' || cue.kind === 'end' ? 'long' : cue.kind === 'yebi' || cue.kind === 'junbi' ? 'short' : null;
  if (bell) audio.bell(bellStyle, bell);
  if (announce) audio.announce(LINES[cue.kind](name), bell ? (bellStyle === 'chime' ? (bell === 'long' ? 5200 : 2800) : 2600) : 0);
  if (cue.kind === 'start') {
    // 듣기 평가는 본령 직후 안내 방송이 끝날 즈음 시작
    void playListeningFor(slot?.setId, 0);
  }
  if (cue.kind === 'end') audio.stopListening();
  if ('vibrate' in navigator && (cue.kind === 'ten' || cue.kind === 'five')) navigator.vibrate?.(200);
}

async function playListeningFor(setId: string | undefined, offset: number) {
  if (!setId) return;
  const set = useLibrary.getState().sets.find((x) => x.id === setId);
  if (!set?.listeningFileId) return;
  const f = await db.get('files', set.listeningFileId);
  if (f) await audio.playListening(f.blob, offset);
}
