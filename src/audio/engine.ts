/**
 * 고사장 소리. 녹음 파일 없이 Web Audio로 직접 합성한다.
 */

export type NoiseLevel = 'off' | 'quiet' | 'normal' | 'loud' | 'chaos';
export type BellStyle = 'chime' | 'electronic' | 'tone';
export type NoiseKind =
  | 'page'
  | 'cough'
  | 'chair'
  | 'click'
  | 'eraser'
  | 'sigh'
  | 'sniff'
  | 'steps'
  | 'drop';

export const NOISE_LABELS: Record<NoiseKind, string> = {
  page: '시험지 넘기는 소리',
  cough: '기침',
  chair: '의자 끄는 소리',
  click: '샤프 딸깍',
  eraser: '지우개질',
  sigh: '한숨',
  sniff: '코 훌쩍임',
  steps: '감독관 발소리',
  drop: '필기구 떨어뜨림',
};

export const LEVEL_LABELS: Record<NoiseLevel, string> = {
  off: '끔',
  quiet: '조용한 고사장',
  normal: '보통',
  loud: '어수선함',
  chaos: '최악의 고사장',
};

/** 이벤트 사이 평균 간격(초) */
const LEVEL_GAP: Record<NoiseLevel, number> = { off: 0, quiet: 70, normal: 28, loud: 11, chaos: 4.5 };

/** 소리마다 다른 빈도 가중치 */
const WEIGHT: Record<NoiseKind, number> = {
  page: 5, cough: 2, chair: 1.4, click: 3, eraser: 2, sigh: 1, sniff: 1.6, steps: 0.7, drop: 0.5,
};

export const ALL_NOISES = Object.keys(NOISE_LABELS) as NoiseKind[];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

class Engine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: GainNode;
  private bellBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private room: { nodes: AudioNode[]; gain: GainNode } | null = null;
  private timer: number | null = null;
  private level: NoiseLevel = 'off';
  private enabled = new Set<NoiseKind>(ALL_NOISES);
  private listening: HTMLAudioElement | null = null;
  private listeningUrl: string | null = null;
  volume = { bell: 0.9, noise: 0.7, room: 0.5 };

  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.bus = this.ctx.createGain();
      this.bus.gain.value = this.volume.noise;
      this.bus.connect(this.master);
      this.bellBus = this.ctx.createGain();
      this.bellBus.gain.value = this.volume.bell;
      this.bellBus.connect(this.master);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices();
  }

  setVolumes(v: Partial<typeof this.volume>) {
    Object.assign(this.volume, v);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(this.volume.noise, t, 0.05);
    this.bellBus.gain.setTargetAtTime(this.volume.bell, t, 0.05);
    if (this.room) this.room.gain.gain.setTargetAtTime(this.volume.room * 0.22, t, 0.2);
  }

  // ───────── 백색소음(고사장 공조음) ─────────

  startRoom() {
    if (!this.ctx || this.room) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(this.volume.room * 0.22, ctx.currentTime, 1.2);
    gain.connect(this.master);

    const src = this.loopNoise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    lp.Q.value = 0.3;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain).connect(lp.frequency);
    src.connect(lp).connect(gain);

    const src2 = this.loopNoise();
    const lp2 = ctx.createBiquadFilter();
    lp2.type = 'lowpass';
    lp2.frequency.value = 140;
    const g2 = ctx.createGain();
    g2.gain.value = 1.6;
    src2.connect(lp2).connect(g2).connect(gain);

    // 형광등·환풍기 험 (60Hz 계열)
    const hum = ctx.createOscillator();
    hum.frequency.value = 120;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.012;
    hum.connect(humGain).connect(gain);

    [src, src2, hum, lfo].forEach((n) => n.start());
    this.room = { nodes: [src, src2, hum, lfo], gain };
  }

  stopRoom() {
    if (!this.ctx || !this.room) return;
    const room = this.room;
    this.room = null;
    room.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    window.setTimeout(() => {
      room.nodes.forEach((n) => (n as AudioScheduledSourceNode).stop?.());
      room.gain.disconnect();
    }, 2000);
  }

  private loopNoise() {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }

  // ───────── 랜덤 소음 ─────────

  setNoise(level: NoiseLevel, enabled: NoiseKind[]) {
    this.level = level;
    this.enabled = new Set(enabled);
  }

  startRandom() {
    this.stopRandom();
    const tick = () => {
      const gap = LEVEL_GAP[this.level];
      if (!gap || !this.enabled.size) {
        this.timer = window.setTimeout(tick, 3000);
        return;
      }
      // 지수분포 간격: 몰릴 때도, 한참 조용할 때도 있다
      const wait = Math.min(gap * 4, -Math.log(1 - Math.random()) * gap);
      this.timer = window.setTimeout(() => {
        this.playRandom();
        tick();
      }, wait * 1000);
    };
    tick();
  }

  stopRandom() {
    if (this.timer != null) window.clearTimeout(this.timer);
    this.timer = null;
  }

  playRandom() {
    const kinds = [...this.enabled];
    if (!kinds.length) return;
    const total = kinds.reduce((a, k) => a + WEIGHT[k], 0);
    let r = Math.random() * total;
    for (const k of kinds) {
      r -= WEIGHT[k];
      if (r <= 0) return this.play(k);
    }
  }

  play(kind: NoiseKind) {
    if (!this.ctx) return;
    // 자리 주변 어딘가: 좌우와 거리를 무작위로
    const pan = rand(-0.9, 0.9);
    const dist = rand(0.35, 1);
    const out = this.ctx.createStereoPanner();
    out.pan.value = pan;
    const g = this.ctx.createGain();
    g.gain.value = dist;
    out.connect(g).connect(this.bus);
    const t = this.ctx.currentTime + 0.02;
    switch (kind) {
      case 'page': return this.page(out, t);
      case 'cough': return this.cough(out, t);
      case 'chair': return this.chair(out, t);
      case 'click': return this.click(out, t);
      case 'eraser': return this.eraser(out, t);
      case 'sigh': return this.sigh(out, t);
      case 'sniff': return this.sniff(out, t);
      case 'steps': return this.steps(out, t, pan);
      case 'drop': return this.drop(out, t);
    }
  }

  private burst(dest: AudioNode, t: number, dur: number, filters: BiquadFilterNode[], env: (g: AudioParam) => void) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const g = ctx.createGain();
    g.gain.value = 0;
    env(g.gain);
    let node: AudioNode = s;
    for (const f of filters) node = node.connect(f);
    node.connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  private filter(type: BiquadFilterType, freq: number, q = 1) {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private page(dest: AudioNode, t: number) {
    const dur = rand(0.35, 0.7);
    const n = 48;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const shape = Math.sin(Math.PI * Math.min(1, x * 1.3)) ** 0.7;
      curve[i] = shape * (0.35 + Math.random() * 0.65) * 0.5;
    }
    curve[n - 1] = 0;
    const bp = this.filter('bandpass', rand(2200, 3800), 0.7);
    bp.frequency.setValueAtTime(bp.frequency.value, t);
    bp.frequency.linearRampToValueAtTime(bp.frequency.value * 1.6, t + dur);
    this.burst(dest, t, dur, [this.filter('highpass', 900), bp], (g) => g.setValueCurveAtTime(curve, t, dur));
    // 종이가 책상에 닿는 소리
    this.burst(dest, t + dur * 0.92, 0.12, [this.filter('lowpass', 900)], (g) => {
      g.setValueAtTime(0, t + dur * 0.92);
      g.linearRampToValueAtTime(0.18, t + dur * 0.92 + 0.01);
      g.exponentialRampToValueAtTime(0.001, t + dur * 0.92 + 0.12);
    });
  }

  private cough(dest: AudioNode, t: number) {
    const ctx = this.ctx!;
    const count = Math.random() < 0.5 ? 1 : Math.random() < 0.7 ? 2 : 3;
    const f0 = rand(150, 240);
    let at = t;
    for (let i = 0; i < count; i++) {
      const dur = rand(0.16, 0.28);
      const peak = i === 0 ? 0.9 : rand(0.5, 0.8);
      const env = (g: AudioParam) => {
        g.setValueAtTime(0, at);
        g.linearRampToValueAtTime(peak, at + 0.012);
        g.exponentialRampToValueAtTime(peak * 0.3, at + dur * 0.35);
        g.exponentialRampToValueAtTime(0.001, at + dur);
      };
      this.burst(dest, at, dur, [this.filter('bandpass', rand(550, 850), 1.2)], env);
      this.burst(dest, at, dur, [this.filter('bandpass', rand(1500, 2100), 2)], (g) => {
        g.setValueAtTime(0, at);
        g.linearRampToValueAtTime(peak * 0.35, at + 0.01);
        g.exponentialRampToValueAtTime(0.001, at + dur * 0.7);
      });
      // 성대 울림
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 1.3, at);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.8, at + dur);
      const lp = this.filter('lowpass', 700, 2);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0, at);
      og.gain.linearRampToValueAtTime(0.09, at + 0.03);
      og.gain.exponentialRampToValueAtTime(0.001, at + dur);
      o.connect(lp).connect(og).connect(dest);
      o.start(at);
      o.stop(at + dur + 0.05);
      at += dur + rand(0.08, 0.2);
    }
  }

  private chair(dest: AudioNode, t: number) {
    const ctx = this.ctx!;
    const dur = rand(0.35, 0.9);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const base = rand(85, 170);
    o.frequency.setValueAtTime(base, t);
    const steps = 14;
    for (let i = 1; i <= steps; i++) o.frequency.linearRampToValueAtTime(base * rand(0.8, 1.35), t + (dur * i) / steps);
    const bp = this.filter('bandpass', rand(700, 1300), 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.05);
    g.gain.setValueAtTime(0.16, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(bp).connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    this.burst(dest, t, dur, [this.filter('bandpass', 2400, 1.5)], (gg) => {
      gg.setValueAtTime(0, t);
      gg.linearRampToValueAtTime(0.12, t + 0.05);
      gg.linearRampToValueAtTime(0, t + dur);
    });
  }

  private click(dest: AudioNode, t: number) {
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const at = t + i * rand(0.12, 0.2);
      this.burst(dest, at, 0.03, [this.filter('highpass', 2500), this.filter('bandpass', rand(4200, 6200), 9)], (g) => {
        g.setValueAtTime(0, at);
        g.linearRampToValueAtTime(1.4, at + 0.001);
        g.exponentialRampToValueAtTime(0.001, at + 0.025);
      });
    }
  }

  private eraser(dest: AudioNode, t: number) {
    const ctx = this.ctx!;
    const dur = rand(0.8, 1.8);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rand(5, 8);
    const depth = ctx.createGain();
    depth.gain.value = 0.11;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const bp = this.filter('bandpass', rand(900, 1500), 0.9);
    const g = ctx.createGain();
    g.gain.value = 0.11;
    lfo.connect(depth).connect(g.gain);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.08);
    env.gain.setValueAtTime(1, t + dur - 0.1);
    env.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(bp).connect(g).connect(env).connect(dest);
    s.start(t, Math.random());
    lfo.start(t);
    s.stop(t + dur);
    lfo.stop(t + dur);
  }

  private sigh(dest: AudioNode, t: number) {
    const dur = rand(1.0, 1.7);
    const lp = this.filter('lowpass', 1400, 0.8);
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(450, t + dur);
    this.burst(dest, t, dur, [lp], (g) => {
      g.setValueAtTime(0, t);
      g.linearRampToValueAtTime(0.32, t + dur * 0.25);
      g.exponentialRampToValueAtTime(0.001, t + dur);
    });
  }

  private sniff(dest: AudioNode, t: number) {
    const n = Math.random() < 0.6 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const at = t + i * 0.35;
      this.burst(dest, at, 0.28, [this.filter('highpass', 1800), this.filter('bandpass', 3200, 1)], (g) => {
        g.setValueAtTime(0, at);
        g.linearRampToValueAtTime(0.45, at + 0.2);
        g.linearRampToValueAtTime(0, at + 0.27);
      });
    }
  }

  private steps(dest: StereoPannerNode, t: number, pan: number) {
    const ctx = this.ctx!;
    const n = 5 + Math.floor(Math.random() * 5);
    const gap = rand(0.5, 0.65);
    const dir = pan > 0 ? -1 : 1;
    dest.pan.setValueAtTime(pan, t);
    dest.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, pan + dir * 1.2)), t + n * gap);
    for (let i = 0; i < n; i++) {
      const at = t + i * gap + rand(-0.03, 0.03);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(95, at);
      o.frequency.exponentialRampToValueAtTime(45, at + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.5, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
      o.connect(g).connect(dest);
      o.start(at);
      o.stop(at + 0.13);
      this.burst(dest, at, 0.05, [this.filter('bandpass', 1800, 1.2)], (gg) => {
        gg.setValueAtTime(0, at);
        gg.linearRampToValueAtTime(0.2, at + 0.003);
        gg.exponentialRampToValueAtTime(0.001, at + 0.045);
      });
    }
  }

  private drop(dest: AudioNode, t: number) {
    const ctx = this.ctx!;
    const bounces = [0, 0.16, 0.27, 0.34, 0.385];
    const partials = [2350, 3710, 5240, 6900].map((f) => f * rand(0.9, 1.1));
    bounces.forEach((b, i) => {
      const at = t + b;
      const amp = 0.25 * Math.pow(0.6, i);
      partials.forEach((f, j) => {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(amp / (j + 1), at + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18 - i * 0.02);
        o.connect(g).connect(dest);
        o.start(at);
        o.stop(at + 0.2);
      });
    });
  }

  // ───────── 타종 ─────────

  bell(style: BellStyle, kind: 'long' | 'short') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.05;
    if (style === 'chime') {
      // 딩-동-댕-동
      const motif = kind === 'long' ? [659.3, 523.3, 587.3, 392.0, 392.0, 587.3, 659.3, 523.3] : [659.3, 523.3, 587.3, 392.0];
      motif.forEach((f, i) => this.strike(f, t + i * 0.62, i === motif.length - 1 ? 3.2 : 2.2, 0.32));
    } else if (style === 'electronic') {
      const reps = kind === 'long' ? 3 : 2;
      for (let i = 0; i < reps; i++) {
        this.tone(880, t + i * 1.2, 0.5, 0.22, 'triangle');
        this.tone(698.5, t + i * 1.2 + 0.5, 0.65, 0.22, 'triangle');
      }
    } else {
      const reps = kind === 'long' ? 3 : 1;
      for (let i = 0; i < reps; i++) this.tone(1000, t + i * 0.9, 0.55, 0.18, 'sine');
    }
  }

  private strike(freq: number, t: number, decay: number, amp: number) {
    const ctx = this.ctx!;
    const ratios = [1, 2, 2.76, 5.4, 8.93];
    const amps = [1, 0.5, 0.35, 0.12, 0.05];
    ratios.forEach((r, i) => {
      const o = ctx.createOscillator();
      o.frequency.value = freq * r;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * amps[i], t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay / (1 + i * 0.6));
      o.connect(g).connect(this.bellBus);
      o.start(t);
      o.stop(t + decay + 0.1);
    });
  }

  private tone(freq: number, t: number, dur: number, amp: number, type: OscillatorType) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.02);
    g.gain.setValueAtTime(amp, t + dur - 0.08);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.bellBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ───────── 안내 방송 ─────────

  announce(text: string, delayMs = 0) {
    if (!('speechSynthesis' in window)) return;
    window.setTimeout(() => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ko-KR';
        u.rate = 0.95;
        u.volume = Math.min(1, this.volume.bell + 0.1);
        const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith('ko'));
        if (voice) u.voice = voice;
        window.speechSynthesis.speak(u);
      } catch {
        /* 음성 합성이 없는 기기 */
      }
    }, delayMs);
  }

  // ───────── 듣기 평가 음원 ─────────

  async playListening(blob: Blob, offsetSec = 0) {
    this.stopListening();
    this.listeningUrl = URL.createObjectURL(blob);
    const a = new Audio(this.listeningUrl);
    this.listening = a;
    a.volume = 1;
    await new Promise<void>((resolve) => {
      a.addEventListener('loadedmetadata', () => resolve(), { once: true });
      a.addEventListener('error', () => resolve(), { once: true });
    });
    if (offsetSec > 0) {
      if (Number.isFinite(a.duration) && offsetSec >= a.duration) return;
      a.currentTime = offsetSec;
    }
    try {
      await a.play();
    } catch {
      /* 자동 재생 차단 */
    }
  }

  pauseListening(paused: boolean) {
    if (!this.listening) return;
    if (paused) this.listening.pause();
    else void this.listening.play().catch(() => undefined);
  }

  stopListening() {
    this.listening?.pause();
    this.listening = null;
    if (this.listeningUrl) URL.revokeObjectURL(this.listeningUrl);
    this.listeningUrl = null;
  }

  get listeningActive() {
    return !!this.listening && !this.listening.paused && !this.listening.ended;
  }

  stopAll() {
    this.stopRandom();
    this.stopRoom();
    this.stopListening();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }
}

export const audio = new Engine();
