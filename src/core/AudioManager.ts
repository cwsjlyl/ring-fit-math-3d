export type SfxName =
  | 'jump'
  | 'spring'
  | 'squat'
  | 'lane'
  | 'coin'
  | 'monster_smash'
  | 'correct'
  | 'wrong'
  | 'fever'
  | 'whistle'
  | 'boss_hit'
  | 'victory'
  | 'tick'
  | 'go'
  | 'bump'
  | 'ring_blast'
  | 'supernova'
  | 'shop_buy';

const PENTATONIC_RATIOS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2];

/**
 * Pure Web Audio API athletic game synthesizer with optional external SFX buffer support
 * (compatible with free SFX from Casper https://www.casper.tw/sound-effects/zh-tw/ and Kenney CC0).
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private externalBuffers: Map<SfxName, AudioBuffer> = new Map();
  private muted = false;
  public voiceReadout = true;
  private coinPitchStep = 0;
  private lastCoinTime = 0;
  private musicTimer = 0;
  private musicStep = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public async preloadExternalSfx(sfxMap: Record<string, string>): Promise<void> {
    const entries = Object.entries(sfxMap);
    if (entries.length === 0) return;

    this.unlock();
    if (!this.ctx) return;

    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arrayBuf = await res.arrayBuffer();
          const decoded = await this.ctx!.decodeAudioData(arrayBuf);
          this.externalBuffers.set(key as SfxName, decoded);
        } catch {
          // Fallback to Web Audio synthesizer silently
        }
      }),
    );
  }

  public play(name: SfxName, intensity = 1): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const buffer = this.externalBuffers.get(name);
    if (buffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const gain = this.ctx.createGain();
      gain.gain.value = Math.min(1.2, Math.max(0.2, intensity));
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start();
      return;
    }

    const now = this.ctx.currentTime;
    switch (name) {
      case 'jump':
        this.synthSweep(now, 260, 680, 0.16, 'triangle', 0.35);
        this.synthTone(now + 0.06, 780, 0.08, 'sine', 0.16);
        break;
      case 'spring':
        this.synthSweep(now, 210, 980, 0.28, 'triangle', 0.42);
        this.synthSweep(now + 0.08, 420, 1260, 0.24, 'sine', 0.26);
        break;
      case 'monster_smash':
        this.synthSweep(now, 220, 62, 0.18, 'sawtooth', 0.34);
        this.synthTone(now + 0.04, 659.25, 0.16, 'triangle', 0.34);
        this.synthTone(now + 0.1, 987.77, 0.22, 'triangle', 0.3);
        break;
      case 'squat':
        this.synthSweep(now, 320, 145, 0.14, 'sine', 0.28);
        break;
      case 'lane':
        this.synthSweep(now, 440, 560, 0.06, 'triangle', 0.18);
        break;
      case 'coin': {
        if (now - this.lastCoinTime > 1.2) {
          this.coinPitchStep = 0;
        } else {
          this.coinPitchStep = Math.min(PENTATONIC_RATIOS.length - 1, this.coinPitchStep + 1);
        }
        this.lastCoinTime = now;
        const baseFreq = 587.33 * PENTATONIC_RATIOS[this.coinPitchStep];
        this.synthTone(now, baseFreq, 0.09, 'sine', 0.28);
        this.synthTone(now + 0.045, baseFreq * 1.5, 0.14, 'triangle', 0.2);
        break;
      }
      case 'correct': {
        const boost = Math.min(1.25, 1 + (intensity - 1) * 0.06);
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, idx) => {
          this.synthTone(now + idx * 0.055, f * boost, 0.22, 'triangle', 0.32);
          this.synthTone(now + idx * 0.055, f * boost * 2, 0.16, 'sine', 0.12);
        });
        break;
      }
      case 'wrong':
        this.synthSweep(now, 340, 270, 0.18, 'triangle', 0.28);
        this.synthSweep(now + 0.18, 260, 210, 0.26, 'sine', 0.25);
        break;
      case 'fever': {
        const arp = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        arp.forEach((f, i) => {
          this.synthTone(now + i * 0.06, f, 0.28, 'sawtooth', 0.16);
          this.synthTone(now + i * 0.06, f, 0.32, 'triangle', 0.26);
        });
        break;
      }
      case 'whistle': {
        const osc = this.ctx.createOscillator();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2450, now);
        osc.frequency.exponentialRampToValueAtTime(2650, now + 0.45);
        lfo.frequency.value = 34;
        lfoGain.gain.value = 95;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.32, now + 0.03);
        gain.gain.setValueAtTime(0.32, now + 0.38);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        lfo.start(now);
        osc.stop(now + 0.56);
        lfo.stop(now + 0.56);
        break;
      }
      case 'boss_hit':
        this.synthSweep(now, 180, 58, 0.24, 'sawtooth', 0.35);
        this.synthTone(now + 0.05, 523.25, 0.2, 'triangle', 0.3);
        this.synthTone(now + 0.12, 783.99, 0.26, 'triangle', 0.32);
        break;
      case 'victory': {
        const melody = [
          { t: 0, f: 523.25, d: 0.14 },
          { t: 0.13, f: 659.25, d: 0.14 },
          { t: 0.26, f: 783.99, d: 0.16 },
          { t: 0.42, f: 1046.5, d: 0.45 },
        ];
        for (const n of melody) {
          this.synthTone(now + n.t, n.f, n.d, 'triangle', 0.32);
          this.synthTone(now + n.t, n.f * 0.5, n.d, 'sine', 0.18);
        }
        break;
      }
      case 'tick':
        this.synthTone(now, 660, 0.09, 'sine', 0.24);
        break;
      case 'go':
        this.synthTone(now, 880, 0.12, 'triangle', 0.3);
        this.synthTone(now + 0.09, 1318.5, 0.28, 'triangle', 0.32);
        break;
      case 'bump':
        this.synthSweep(now, 170, 75, 0.16, 'sawtooth', 0.24);
        break;
      case 'ring_blast':
        this.synthSweep(now, 150, 920, 0.34, 'sawtooth', 0.28);
        this.synthSweep(now + 0.04, 320, 1480, 0.38, 'triangle', 0.34);
        this.synthTone(now + 0.12, 1046.5, 0.32, 'sine', 0.28);
        this.synthTone(now + 0.18, 1567.98, 0.35, 'triangle', 0.24);
        break;
      case 'supernova': {
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
        chord.forEach((f, i) => {
          this.synthTone(now + i * 0.045, f, 0.36, 'triangle', 0.26);
          this.synthTone(now + i * 0.045, f * 1.5, 0.28, 'sine', 0.12);
        });
        break;
      }
      case 'shop_buy':
        this.synthTone(now, 783.99, 0.1, 'triangle', 0.28);
        this.synthTone(now + 0.07, 1046.5, 0.14, 'triangle', 0.3);
        this.synthTone(now + 0.14, 1567.98, 0.22, 'sine', 0.25);
        break;
    }
  }

  private synthTone(
    startTime: number,
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private synthSweep(
    startTime: number,
    fromFreq: number,
    toFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), startTime + duration);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /**
   * Optional Web Speech API (speechSynthesis) readout for multiplication questions
   * to reduce visual reading load while running.
   */
  public speakQuestion(
    a: number,
    b: number,
    mode: 'standard' | 'reverse',
    product: number,
    customSpeechText?: string,
  ): void {
    if (this.muted || !this.voiceReadout) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const text =
        customSpeechText ??
        (mode === 'standard' ? `${a} 乘 ${b} 等於幾多？` : `${a} 乘幾多等於 ${product}？`);
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const zhVoice =
        voices.find((v) => /zh-HK|yue/i.test(v.lang)) ??
        voices.find((v) => /zh-TW|zh-Hant/i.test(v.lang)) ??
        voices.find((v) => /zh/i.test(v.lang));
      if (zhVoice) {
        utter.voice = zhVoice;
        utter.lang = zhVoice.lang;
      } else {
        utter.lang = 'zh-HK';
      }
      utter.rate = 1.08;
      utter.pitch = 1.06;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Gracefully ignore in environments without speech synthesis
    }
  }

  public stopSpeech(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // noop
    }
  }

  private synthPercussion(startTime: number, kind: 'kick' | 'tom' | 'shaker'): void {
    if (!this.ctx || !this.masterGain) return;
    if (kind === 'kick' || kind === 'tom') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const startFreq = kind === 'kick' ? 135 : 195;
      const endFreq = kind === 'kick' ? 42 : 92;
      osc.frequency.setValueAtTime(startFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + 0.11);
      gain.gain.setValueAtTime(kind === 'kick' ? 0.13 : 0.1, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + 0.13);
    } else {
      // Crisp metallic sleigh-bell / hi-hat tick
      this.synthTone(startTime, 5200, 0.032, 'triangle', 0.024);
      this.synthTone(startTime, 7400, 0.026, 'sine', 0.018);
    }
  }

  /**
   * 4 Unique World Background Music Soundtracks (16-step musical loops):
   * - canyon:  Upbeat Sunny Nintendo Adventure (C-Major bouncy marimba & brassy bass)
   * - glacier: Sparkling Winter Wonderland (F-Lydian crystalline celesta bells & sleigh-bell pulse)
   * - volcano: Heroic Volcanic Tribal Groove (D-Dorian driving synth-brass & tribal toms)
   * - galaxy:  Cosmic Starlight Synthwave (A-Minor lush space arpeggios & deep sub-bass)
   */
  public tickMusic(
    dt: number,
    active: boolean,
    feverActive: boolean,
    runIntensity: number,
    comboStreak = 0,
    worldId: 'canyon' | 'glacier' | 'volcano' | 'galaxy' = 'canyon',
  ): void {
    if (!active || this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    const baseTempo =
      worldId === 'volcano'
        ? 0.25
        : worldId === 'glacier'
          ? 0.29
          : worldId === 'galaxy'
            ? 0.27
            : 0.28;
    const interval =
      comboStreak >= 8
        ? baseTempo * 0.64
        : feverActive
          ? baseTempo * 0.76
          : Math.max(baseTempo * 0.85, baseTempo * 1.24 - runIntensity * 0.09);

    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = interval;

    const now = this.ctx.currentTime;
    const step = this.musicStep % 16;
    this.musicStep += 1;

    if (worldId === 'glacier') {
      // ❄️ Glacier: F-Lydian glistening celesta bells + airy chime + sleigh-bell rhythm
      const bass = [174.61, 0, 261.63, 0, 196.0, 0, 293.66, 0, 164.81, 0, 246.94, 0, 174.61, 0, 220.0, 0];
      const bells = [
        698.46, 880.0, 1046.5, 987.77, 880.0, 698.46, 783.99, 1046.5,
        1174.66, 1046.5, 880.0, 783.99, 698.46, 880.0, 1046.5, 1396.91,
      ];
      if (bass[step] > 0) this.synthTone(now, bass[step], 0.24, 'sine', 0.068);
      this.synthTone(now, bells[step], 0.22, 'sine', feverActive ? 0.072 : 0.052);
      if (step % 2 === 0) this.synthTone(now + 0.015, bells[step] * 2, 0.14, 'triangle', 0.022);
      if (step % 2 === 1) this.synthPercussion(now, 'shaker');
    } else if (worldId === 'volcano') {
      // 🌋 Volcano: D-Dorian heroic driving synth-brass + tribal toms + energetic bass
      const bass = [
        146.83, 146.83, 174.61, 146.83, 196.0, 196.0, 220.0, 196.0,
        130.81, 130.81, 164.81, 146.83, 174.61, 196.0, 220.0, 146.83,
      ];
      const brass = [
        587.33, 0, 659.25, 698.46, 783.99, 0, 698.46, 659.25,
        523.25, 0, 587.33, 659.25, 698.46, 783.99, 880.0, 0,
      ];
      this.synthTone(now, bass[step], 0.14, 'sawtooth', feverActive ? 0.06 : 0.045);
      this.synthTone(now, bass[step] * 0.5, 0.14, 'triangle', 0.06);
      if (brass[step] > 0) {
        this.synthTone(now, brass[step], 0.16, 'triangle', feverActive ? 0.08 : 0.062);
      }
      if (step % 4 === 0) this.synthPercussion(now, 'kick');
      if (step % 4 === 2 || step === 15) this.synthPercussion(now, 'tom');
    } else if (worldId === 'galaxy') {
      // 🌌 Galaxy: A-Minor cosmic synthwave arpeggio + deep warm sub-bass
      const bass = [
        110.0, 0, 110.0, 164.81, 130.81, 0, 130.81, 196.0,
        146.83, 0, 146.83, 220.0, 164.81, 0, 196.0, 164.81,
      ];
      const arp = [
        440.0, 523.25, 659.25, 880.0, 523.25, 659.25, 783.99, 1046.5,
        587.33, 698.46, 880.0, 1174.66, 659.25, 783.99, 987.77, 1318.51,
      ];
      if (bass[step] > 0) this.synthTone(now, bass[step], 0.2, 'triangle', 0.08);
      this.synthTone(now, arp[step], 0.17, 'sine', 0.058);
      this.synthTone(now + 0.02, arp[step] * 0.5, 0.15, 'triangle', 0.032);
      if (step % 4 === 0) this.synthPercussion(now, 'kick');
      if (step % 4 === 2) this.synthPercussion(now, 'shaker');
    } else {
      // ☀️ Canyon (Meadow): Upbeat C-Major Nintendo Ring Fit adventure marimba + lively beat
      const bass = [
        130.81, 0, 196.0, 0, 164.81, 0, 196.0, 164.81,
        146.83, 0, 220.0, 0, 196.0, 0, 246.94, 196.0,
      ];
      const lead = [
        523.25, 659.25, 783.99, 0, 880.0, 783.99, 659.25, 523.25,
        587.33, 659.25, 783.99, 880.0, 1046.5, 0, 880.0, 783.99,
      ];
      if (bass[step] > 0) this.synthTone(now, bass[step], 0.14, 'triangle', feverActive ? 0.088 : 0.068);
      if (lead[step] > 0) this.synthTone(now, lead[step], 0.13, 'triangle', feverActive ? 0.078 : 0.055);
      if (step % 4 === 0) this.synthPercussion(now, 'kick');
      if (step % 2 === 1) this.synthPercussion(now, 'shaker');
    }

    // Extra harmonic sparkle on Fever (x3), Rainbow (x5) & Supernova (x8)
    if (feverActive && step % 2 === 0) {
      const sparkle = [1046.5, 1174.66, 1318.51, 1567.98];
      const f = sparkle[(step / 2) % sparkle.length];
      this.synthTone(now + 0.02, f, 0.11, 'sine', comboStreak >= 5 ? 0.048 : 0.032);
      if (comboStreak >= 8) {
        this.synthTone(now + 0.045, f * 1.5, 0.09, 'triangle', 0.03);
      }
    }
  }

  public dispose(): void {
    this.stopSpeech();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.externalBuffers.clear();
  }
}
