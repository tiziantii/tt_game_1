import { SONGS, STEPS_PER_BAR, type DrumKind, type Instrument, type SongId } from '../game/songs';

// Spielt die Musik aus `src/game/songs.ts` mit selbst erzeugten Retro-Klängen ab
// (Web Audio, keine Musikdateien nötig). Es gibt nur einen Musik-Spieler für das ganze Spiel.
//
// Browser erlauben Ton erst nach dem ersten Antippen. Deshalb merkt sich der Spieler,
// welches Lied laufen soll, und startet es beim ersten Tippen.

const LOOKAHEAD = 0.15; // so viele Sekunden im Voraus werden Noten eingeplant
const STORAGE_KEY = 'lagerfeuer-ton-aus';

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class MusicPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private songGain: GainNode | null = null;
  private pulse: Record<string, PeriodicWave> = {};
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;

  private wanted: SongId | null = null;
  private current: SongId | null = null;
  private step = 0;
  private nextTime = 0;
  private byStep = new Map<number, { instrument: Instrument | DrumKind; midi: number; len: number; volume: number }[]>();
  private switching = false;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  /** Einmal beim ersten Antippen aufrufen. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.45;
    this.master.connect(this.ctx.destination);
    this.songGain = this.ctx.createGain();
    this.songGain.connect(this.master);
    this.pulse = { narrow: this.pulseWave(0.125), quarter: this.pulseWave(0.25), half: this.pulseWave(0.5) };
    this.noise = this.makeNoise();
    void this.ctx.resume();
    if (this.wanted) this.start(this.wanted);
  }

  /** Lied wechseln (mit kurzem Ausblenden). Läuft es schon, passiert nichts. */
  play(id: SongId): void {
    this.wanted = id;
    if (!this.ctx || this.current === id || this.switching) return;
    if (!this.current) return this.start(id);
    this.switching = true;
    const now = this.ctx.currentTime;
    this.songGain!.gain.cancelScheduledValues(now);
    this.songGain!.gain.setValueAtTime(this.songGain!.gain.value, now);
    this.songGain!.gain.linearRampToValueAtTime(0, now + 0.5);
    window.setTimeout(() => {
      this.switching = false;
      this.start(this.wanted ?? id);
    }, 520);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // nicht schlimm, dann merkt es sich der Browser eben nicht
    }
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ---------- intern ----------

  private start(id: SongId): void {
    if (!this.ctx) return;
    const song = SONGS[id];
    this.current = id;
    this.byStep.clear();
    for (const t of song.tracks) {
      for (const n of t.notes) this.add(n.step, { instrument: t.instrument, midi: n.midi, len: n.len, volume: t.volume });
    }
    for (const h of song.drums.hits) this.add(h.step, { instrument: h.kind, midi: 0, len: 1, volume: song.drums.volume });
    this.step = 0;
    const now = this.ctx.currentTime;
    this.nextTime = now + 0.08;
    this.songGain!.gain.cancelScheduledValues(now);
    this.songGain!.gain.setValueAtTime(0, now);
    this.songGain!.gain.linearRampToValueAtTime(1, now + 0.6);
    if (this.timer === null) this.timer = window.setInterval(() => this.tick(), 25);
  }

  private add(step: number, ev: { instrument: Instrument | DrumKind; midi: number; len: number; volume: number }): void {
    const list = this.byStep.get(step) ?? [];
    list.push(ev);
    this.byStep.set(step, list);
  }

  private tick(): void {
    if (!this.ctx || !this.current || this.switching) return;
    const song = SONGS[this.current];
    const stepDur = 60 / song.bpm / 4;
    const total = song.bars * STEPS_PER_BAR;
    // Wenn der Tab im Hintergrund war, nicht alle verpassten Noten auf einmal nachholen.
    if (this.nextTime < this.ctx.currentTime - 0.3) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + LOOKAHEAD) {
      for (const ev of this.byStep.get(this.step) ?? []) this.sound(ev, this.nextTime, ev.len * stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % total;
    }
  }

  private sound(ev: { instrument: Instrument | DrumKind; midi: number; volume: number }, t: number, dur: number): void {
    switch (ev.instrument) {
      case 'lead':
        return this.tone(this.current === 'camp' ? this.pulse.quarter : this.pulse.half, midiToHz(ev.midi), t, dur, 0.16 * ev.volume, true);
      case 'harmony':
        return this.tone(this.pulse.narrow, midiToHz(ev.midi), t, dur * 0.9, 0.16 * ev.volume, false);
      case 'bass':
        return this.tone('triangle', midiToHz(ev.midi), t, dur * 0.95, 0.5 * ev.volume, false);
      case 'kick':
        return this.kick(t, ev.volume);
      case 'snare':
        return this.hit(t, 0.12, 'bandpass', 1800, 0.35 * ev.volume);
      case 'hat':
        return this.hit(t, 0.035, 'highpass', 7000, 0.18 * ev.volume);
    }
  }

  private tone(wave: PeriodicWave | OscillatorType, hz: number, t: number, dur: number, vol: number, vibrato: boolean): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    if (typeof wave === 'string') osc.type = wave as OscillatorType;
    else osc.setPeriodicWave(wave);
    osc.frequency.value = hz;
    if (vibrato && dur > 0.3) {
      // leichtes Zittern bei langen Tönen, klingt lebendiger
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(hz * 0.012, t + 0.25);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    }
    const g = ctx.createGain();
    const end = t + Math.max(0.05, dur - 0.02);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.linearRampToValueAtTime(vol * 0.7, t + 0.09);
    g.gain.setValueAtTime(vol * 0.7, end);
    g.gain.linearRampToValueAtTime(0, end + 0.05);
    osc.connect(g).connect(this.songGain!);
    osc.start(t);
    osc.stop(end + 0.08);
  }

  private kick(t: number, volume: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    g.gain.setValueAtTime(0.6 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g).connect(this.songGain!);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  private hit(t: number, dur: number, type: BiquadFilterType, freq: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.songGain!);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** Rechteck-Welle mit einstellbarer Breite: schmal klingt hell und weich, breit voller. */
  private pulseWave(duty: number): PeriodicWave {
    const n = 32;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let i = 1; i < n; i++) real[i] = ((2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty));
    return this.ctx!.createPeriodicWave(real, imag);
  }

  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
}

export const music = new MusicPlayer();
