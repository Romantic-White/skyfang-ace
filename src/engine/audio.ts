import type { AwacsMessage, PickupKind, StyleRank, UserSettings } from '../types';

export type MusicState = 'silent' | 'hangar' | 'combat' | 'boss' | 'overdrive';
export type CannonSoundStyle = 'normal' | 'heavy' | 'laser' | 'wingman';
export type AudioVolumeSettings = Pick<
  UserSettings,
  'masterVolume' | 'musicVolume' | 'sfxVolume' | 'radioVolume'
>;

interface MelodyEvent {
  midi: number;
  steps: number;
  accent?: boolean;
}

const SCHEDULER_INTERVAL_MS = 40;
const LOOKAHEAD_SEC = 0.12;
const PHRASE_STEPS = 64; // 4 bars * 16 sixteenth-note steps
const DUCK_DEPTH_DB = -9;
const DUCK_ATTACK_SEC = 0.045;
const DUCK_RELEASE_SEC = 0.35;

const BPM_BY_STATE: Record<'hangar' | 'combat' | 'boss', number> = {
  hangar: 104,
  combat: 132,
  boss: 140,
};

// D minor / Phrygian aviation briefing chords (4 bars)
const HANGAR_CHORDS: readonly (readonly number[])[] = [
  [50, 53, 57, 64], // Dm9
  [50, 51, 55, 58], // Phrygian Eb/D tension
  [46, 50, 53, 57], // BbMaj7
  [45, 50, 52, 55], // A7sus4
];
const HANGAR_BASS_ROOTS: readonly number[] = [38, 38, 46, 45]; // D2, D2, Bb2, A2
const HANGAR_SONAR_NOTES: Readonly<Record<number, number>> = {
  6: 81, // A5
  22: 82, // Bb5
  38: 86, // D6
  54: 81, // A5
};

// Combat progression: Dm -> Bb -> C -> Gm/A
const COMBAT_CHORDS: readonly (readonly number[])[] = [
  [50, 53, 57], // Dm
  [46, 50, 53], // Bb
  [48, 52, 55], // C
  [45, 50, 55], // Asus4 / Gm color
];
const COMBAT_BASS_ROOTS: readonly number[] = [38, 46, 48, 43]; // D2, Bb2, C3, G2 (last half bar steps to A2)
const COMBAT_ARP_BARS: readonly (readonly number[])[] = [
  [62, 65, 69, 65, 62, 69, 67, 65, 62, 65, 69, 72, 69, 67, 65, 64],
  [58, 62, 65, 62, 58, 65, 64, 62, 58, 62, 65, 69, 65, 64, 62, 60],
  [60, 64, 67, 64, 60, 67, 65, 64, 60, 64, 67, 72, 69, 67, 65, 64],
  [55, 58, 62, 58, 57, 62, 64, 65, 57, 61, 64, 69, 67, 65, 64, 61],
];

// Boss progression: Dm -> Bb -> Gm -> A7 (Ace Combat-style heroic minor duel)
const BOSS_CHORDS: readonly (readonly number[])[] = [
  [50, 53, 57, 62], // Dm
  [46, 50, 53, 58], // Bb
  [43, 50, 55, 58], // Gm
  [45, 49, 52, 57], // A7
];
const BOSS_BASS_ROOTS: readonly number[] = [38, 46, 43, 45]; // D2, Bb2, G2, A2
const BOSS_BRASS_MELODY: Readonly<Record<number, MelodyEvent>> = {
  // Bar 1 (Dm)
  0: { midi: 69, steps: 3, accent: true }, // A4
  3: { midi: 67, steps: 1 }, // G4
  4: { midi: 69, steps: 2 }, // A4
  6: { midi: 74, steps: 4, accent: true }, // D5
  10: { midi: 72, steps: 2 }, // C5
  12: { midi: 69, steps: 3 }, // A4
  15: { midi: 67, steps: 1 }, // G4
  // Bar 2 (Bb)
  16: { midi: 70, steps: 3, accent: true }, // Bb4
  19: { midi: 69, steps: 1 }, // A4
  20: { midi: 67, steps: 2 }, // G4
  22: { midi: 65, steps: 4, accent: true }, // F4
  26: { midi: 67, steps: 2 }, // G4
  28: { midi: 69, steps: 4 }, // A4
  // Bar 3 (Gm)
  32: { midi: 67, steps: 3, accent: true }, // G4
  35: { midi: 65, steps: 1 }, // F4
  36: { midi: 67, steps: 2 }, // G4
  38: { midi: 70, steps: 4, accent: true }, // Bb4
  42: { midi: 69, steps: 2 }, // A4
  44: { midi: 67, steps: 2 }, // G4
  46: { midi: 65, steps: 2 }, // F4
  // Bar 4 (A7 -> Dm climax)
  48: { midi: 69, steps: 4, accent: true }, // A4
  52: { midi: 73, steps: 2 }, // C#5
  54: { midi: 76, steps: 4, accent: true }, // E5
  58: { midi: 74, steps: 2 }, // D5
  60: { midi: 73, steps: 2 }, // C#5
  62: { midi: 69, steps: 2 }, // A4
};

// Shimmering high-octave hero counter-melody layered during Overdrive
// Voiced on shared chord tones so it harmonizes cleanly over both Combat & Boss
const OVERDRIVE_SHIMMER: Readonly<Record<number, MelodyEvent>> = {
  // Bar 1 (Dm)
  0: { midi: 86, steps: 2, accent: true }, // D6
  2: { midi: 81, steps: 2 }, // A5
  4: { midi: 77, steps: 2 }, // F5
  6: { midi: 86, steps: 2, accent: true }, // D6
  8: { midi: 84, steps: 2 }, // C6
  10: { midi: 81, steps: 2 }, // A5
  12: { midi: 79, steps: 2 }, // G5
  14: { midi: 81, steps: 2 }, // A5
  // Bar 2 (Bb)
  16: { midi: 82, steps: 2, accent: true }, // Bb5
  18: { midi: 86, steps: 2 }, // D6
  20: { midi: 81, steps: 2 }, // A5
  22: { midi: 77, steps: 2 }, // F5
  24: { midi: 81, steps: 2 }, // A5
  26: { midi: 82, steps: 2 }, // Bb5
  28: { midi: 86, steps: 4, accent: true }, // D6
  // Bar 3 (C / Gm shared tones: G, A, C, D)
  32: { midi: 79, steps: 2, accent: true }, // G5
  34: { midi: 86, steps: 2 }, // D6
  36: { midi: 84, steps: 2 }, // C6
  38: { midi: 81, steps: 2 }, // A5
  40: { midi: 79, steps: 2 }, // G5
  42: { midi: 81, steps: 2 }, // A5
  44: { midi: 84, steps: 2 }, // C6
  46: { midi: 86, steps: 2 }, // D6
  // Bar 4 (A / A7 shared tones: A, D, E)
  48: { midi: 88, steps: 3, accent: true }, // E6
  51: { midi: 86, steps: 1 }, // D6
  52: { midi: 81, steps: 2 }, // A5
  54: { midi: 88, steps: 3, accent: true }, // E6
  57: { midi: 86, steps: 1 }, // D6
  58: { midi: 81, steps: 2 }, // A5
  60: { midi: 86, steps: 2 }, // D6
  62: { midi: 88, steps: 2, accent: true }, // E6
};

// D minor pentatonic / aviation FCS lock-on intervals from D5
const LOCK_SCALE_SEMIS: readonly number[] = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29, 31];
// Ascending D minor pentatonic scale (10 steps across 2 octaves) for cancel-shard collection chains
const CANCEL_SHARD_SEMIS: readonly number[] = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function sliderToGain(slider: number): number {
  const clamped = clamp01(slider);
  return clamped <= 0 ? 0 : clamped * clamped;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function jitter(base: number, pct = 0.06): number {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private muted = false;
  private hidden = false;
  private visibilityBound = false;

  // User slider values (0..1, squared when applied to bus gains)
  private masterVolume = 0.85;
  private musicVolume = 0.65;
  private sfxVolume = 0.85;
  private radioVolume = 0.8;
  private ambienceScale = 1.0;

  // Mixing bus nodes
  private masterGain: GainNode | null = null;
  private musicToneFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private radioVhfFilter: BiquadFilterNode | null = null;

  // Pre-generated reusable noise buffers (allocated once on context init)
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private radioNoiseBuffer: AudioBuffer | null = null;

  // Persistent high-altitude jet ambience voice controls
  private ambienceWindFilter: BiquadFilterNode | null = null;
  private ambienceTurbineOsc: OscillatorNode | null = null;

  // Adaptive music scheduler state
  private targetMusicState: MusicState = 'silent';
  private activeMusicState: MusicState = 'silent';
  private combatBase: 'combat' | 'boss' = 'combat';
  private styleIntensity = 0;
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private duckHoldUntil = 0;

  // Per-event rate limiting timestamps (seconds on ctx.currentTime)
  private lastPlayed: Record<string, number> = {};

  // ---------------------------------------------------------------------------
  // Lifecycle, Mute & Volume Controls
  // ---------------------------------------------------------------------------

  public unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.muted && !this.hidden) {
      if (ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          this.onContextResumed();
        });
      } else {
        this.onContextResumed();
      }
    }
  }

  public setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (muted) {
      this.stopScheduler();
      if (this.masterGain) {
        this.rampParam(this.masterGain.gain, 0, now, 0);
      }
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (this.unlocked && !this.hidden) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          this.onContextResumed();
        });
      } else {
        this.onContextResumed();
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public applySettings(settings: Partial<AudioVolumeSettings>): void {
    if (settings.masterVolume !== undefined) this.masterVolume = clamp01(settings.masterVolume);
    if (settings.musicVolume !== undefined) this.musicVolume = clamp01(settings.musicVolume);
    if (settings.sfxVolume !== undefined) this.sfxVolume = clamp01(settings.sfxVolume);
    if (settings.radioVolume !== undefined) this.radioVolume = clamp01(settings.radioVolume);
    this.syncBusGains(0.03);
  }

  public setMasterVolume(v: number): void {
    this.masterVolume = clamp01(v);
    this.syncBusGains(0.03);
  }

  public setMusicVolume(v: number): void {
    this.musicVolume = clamp01(v);
    this.syncBusGains(0.03);
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = clamp01(v);
    this.syncBusGains(0.03);
  }

  public setRadioVolume(v: number): void {
    this.radioVolume = clamp01(v);
    this.syncBusGains(0.03);
  }

  public setAmbienceVolume(v: number): void {
    this.ambienceScale = clamp01(v);
    this.updateAmbienceForState(this.activeMusicState, 0.08);
  }

  public getVolumes(): AudioVolumeSettings {
    return {
      masterVolume: this.masterVolume,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
      radioVolume: this.radioVolume,
    };
  }

  public getMusicState(): MusicState {
    return this.targetMusicState;
  }

  public setStyleIntensity(intensity01: number): void {
    const next = clamp01(intensity01);
    if (Math.abs(next - this.styleIntensity) < 0.01) return;
    this.styleIntensity = next;

    if (
      this.ctx &&
      this.musicToneFilter &&
      (this.activeMusicState === 'combat' || this.activeMusicState === 'boss')
    ) {
      this.updateMusicFilterForState(this.activeMusicState, 0.35);
    }
  }

  public setMusicState(state: MusicState): void {
    if (state === 'combat' || state === 'boss') {
      this.combatBase = state;
    }
    if (this.targetMusicState === state && this.activeMusicState === state) {
      if (state !== 'silent' && this.ctx && this.unlocked && !this.muted && !this.hidden) {
        this.startScheduler();
      }
      return;
    }

    this.targetMusicState = state;

    if (!this.ctx || !this.unlocked || this.muted || this.hidden) {
      // Remember requested state so it starts cleanly once unlocked/visible
      if (state === 'silent') {
        this.activeMusicState = 'silent';
        this.stopScheduler();
      }
      return;
    }

    if (state === 'silent') {
      this.activeMusicState = 'silent';
      this.stopScheduler();
      this.syncBusGains(0.35);
      this.updateAmbienceForState('silent', 0.45);
      return;
    }

    if (this.activeMusicState === 'silent') {
      this.activeMusicState = state;
      this.stepIndex = 0;
      this.nextStepTime = this.ctx.currentTime + 0.05;
      this.syncBusGains(0.15);
      this.updateMusicFilterForState(state, 0.25);
      this.updateAmbienceForState(state, 0.55);
      this.startScheduler();
      return;
    }

    // Overdrive toggles update filter & ambience promptly while rhythm stays locked on grid
    if (state === 'overdrive' || this.activeMusicState === 'overdrive') {
      this.updateMusicFilterForState(state, 0.22);
      this.updateAmbienceForState(state, 0.35);
    }

    this.startScheduler();
  }

  public duckMusic(durationSec = 1.2, depthDb = DUCK_DEPTH_DB): void {
    const ctx = this.ctx;
    const duckGain = this.musicDuckGain;
    if (!ctx || !duckGain || this.muted || this.hidden) return;

    const now = ctx.currentTime;
    const clampedDur = Math.max(0.15, Math.min(8, durationSec));
    const targetLinear = Math.min(1, Math.max(0.08, dbToLinear(depthDb)));
    const holdUntil = Math.max(this.duckHoldUntil, now + clampedDur);
    this.duckHoldUntil = holdUntil;

    const current = duckGain.gain.value;
    this.cancelParam(duckGain.gain, now);
    duckGain.gain.setValueAtTime(current, now);
    duckGain.gain.linearRampToValueAtTime(targetLinear, now + DUCK_ATTACK_SEC);
    duckGain.gain.setValueAtTime(targetLinear, holdUntil);
    duckGain.gain.linearRampToValueAtTime(1.0, holdUntil + DUCK_RELEASE_SEC);
  }

  // ---------------------------------------------------------------------------
  // Internal Graph Initialization & Visibility Management
  // ---------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.bindVisibilityHandler();

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.initAudioGraph(ctx);
      this.createNoiseBuffers(ctx);
      this.initAmbienceBed(ctx);
      this.syncBusGains(0);
      this.updateMusicFilterForState(this.activeMusicState, 0);
      this.updateAmbienceForState(this.activeMusicState, 0);
    }

    return this.ctx;
  }

  private ensurePlayableContext(): AudioContext | null {
    if (this.muted || this.hidden || this.masterVolume <= 0) return null;
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        this.onContextResumed();
      });
    }
    return ctx;
  }

  private initAudioGraph(ctx: AudioContext): void {
    const masterGain = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.14;

    masterGain.connect(limiter);
    limiter.connect(ctx.destination);

    // Music bus: MusicToneFilter -> MusicGain -> MusicDuckGain -> MasterGain
    const musicToneFilter = ctx.createBiquadFilter();
    musicToneFilter.type = 'lowpass';
    musicToneFilter.frequency.value = 7200;
    musicToneFilter.Q.value = 0.65;

    const musicGain = ctx.createGain();
    const musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = 1.0;

    musicToneFilter.connect(musicGain);
    musicGain.connect(musicDuckGain);
    musicDuckGain.connect(masterGain);

    // SFX bus: SfxGain -> MasterGain
    const sfxGain = ctx.createGain();
    sfxGain.connect(masterGain);

    // Ambience bus: AmbienceGain -> MasterGain
    const ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0;
    ambienceGain.connect(masterGain);

    // Radio bus: [RadioVhfFilter ->] RadioGain -> MasterGain
    const radioGain = ctx.createGain();
    radioGain.connect(masterGain);

    const radioHighpass = ctx.createBiquadFilter();
    radioHighpass.type = 'highpass';
    radioHighpass.frequency.value = 420;
    radioHighpass.Q.value = 0.7;

    const radioBandpass = ctx.createBiquadFilter();
    radioBandpass.type = 'bandpass';
    radioBandpass.frequency.value = 1650;
    radioBandpass.Q.value = 0.95;

    radioBandpass.connect(radioHighpass);
    radioHighpass.connect(radioGain);

    this.masterGain = masterGain;
    this.musicToneFilter = musicToneFilter;
    this.musicGain = musicGain;
    this.musicDuckGain = musicDuckGain;
    this.sfxGain = sfxGain;
    this.ambienceGain = ambienceGain;
    this.radioGain = radioGain;
    this.radioVhfFilter = radioBandpass;
  }

  private createNoiseBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;

    // 2.0s white noise buffer
    const whiteLen = Math.floor(sr * 2.0);
    const whiteBuf = ctx.createBuffer(1, whiteLen, sr);
    const whiteData = whiteBuf.getChannelData(0);
    for (let i = 0; i < whiteLen; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }

    // 3.0s smooth-looping pink noise (Paul Kellet IIR approximation)
    const pinkLen = Math.floor(sr * 3.0);
    const pinkBuf = ctx.createBuffer(1, pinkLen, sr);
    const pinkData = pinkBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let maxAbs = 0.001;
    for (let i = 0; i < pinkLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      pinkData[i] = sample;
      const a = Math.abs(sample);
      if (a > maxAbs) maxAbs = a;
    }
    const norm = 0.85 / maxAbs;
    for (let i = 0; i < pinkLen; i++) {
      pinkData[i] *= norm;
    }
    // Crossfade loop seam (25ms) so looping slipstream is click-free
    const fadeSamples = Math.min(Math.floor(sr * 0.025), Math.floor(pinkLen / 8));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = pinkLen - fadeSamples + i;
      pinkData[i] = pinkData[i] * t + pinkData[tailIdx] * (1 - t);
    }

    // 1.5s gritty VHF squelch static texture
    const radioLen = Math.floor(sr * 1.5);
    const radioBuf = ctx.createBuffer(1, radioLen, sr);
    const radioData = radioBuf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < radioLen; i++) {
      const raw = Math.random() * 2 - 1;
      const grit = Math.tanh((raw - prev * 0.45) * 2.2);
      prev = raw;
      radioData[i] = grit * 0.75;
    }

    this.whiteNoiseBuffer = whiteBuf;
    this.pinkNoiseBuffer = pinkBuf;
    this.radioNoiseBuffer = radioBuf;
  }

  private initAmbienceBed(ctx: AudioContext): void {
    if (!this.ambienceGain || !this.pinkNoiseBuffer) return;

    // Layer 1: High-altitude cockpit slipstream wind
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.pinkNoiseBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 360;
    windFilter.Q.value = 0.85;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.72;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.ambienceGain);
    windSrc.start();

    // Layer 2: Low jet exhaust / fuselage rumble
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = this.pinkNoiseBuffer;
    rumbleSrc.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 145;
    rumbleFilter.Q.value = 1.1;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.58;

    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.ambienceGain);
    rumbleSrc.start(0, 1.15);

    // Layer 3: Subtle distant compressor turbine harmonic
    const turbineOsc = ctx.createOscillator();
    turbineOsc.type = 'sine';
    turbineOsc.frequency.value = 620;

    const turbineGain = ctx.createGain();
    turbineGain.gain.value = 0.045;

    turbineOsc.connect(turbineGain);
    turbineGain.connect(this.ambienceGain);
    turbineOsc.start();

    this.ambienceWindFilter = windFilter;
    this.ambienceTurbineOsc = turbineOsc;
  }

  private bindVisibilityHandler(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    this.hidden = document.hidden;

    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      if (!this.ctx) return;

      if (this.hidden) {
        this.stopScheduler();
        if (this.ctx.state === 'running') {
          void this.ctx.suspend();
        }
      } else if (this.unlocked && !this.muted) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().then(() => {
            this.onContextResumed();
          });
        } else {
          this.onContextResumed();
        }
      }
    });
  }

  private onContextResumed(): void {
    if (!this.ctx || this.muted || this.hidden) return;

    if (this.targetMusicState !== 'silent') {
      if (this.activeMusicState !== this.targetMusicState) {
        this.activeMusicState = this.targetMusicState;
        this.stepIndex = 0;
      }
      this.syncBusGains(0.05);
      this.nextStepTime = this.ctx.currentTime + 0.06;
      this.updateMusicFilterForState(this.activeMusicState, 0.2);
      this.updateAmbienceForState(this.activeMusicState, 0.35);
      this.startScheduler();
    } else {
      this.activeMusicState = 'silent';
      this.syncBusGains(0.04);
      this.updateAmbienceForState('silent', 0.2);
    }
  }

  private syncBusGains(rampSec: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const masterTarget = this.muted ? 0 : sliderToGain(this.masterVolume);
    const musicTarget =
      this.activeMusicState === 'silent' ? 0 : sliderToGain(this.musicVolume);

    if (this.masterGain) {
      this.rampParam(this.masterGain.gain, masterTarget, now, rampSec);
    }
    if (this.musicGain) {
      this.rampParam(this.musicGain.gain, musicTarget, now, rampSec);
    }
    if (this.sfxGain) {
      this.rampParam(this.sfxGain.gain, sliderToGain(this.sfxVolume), now, rampSec);
    }
    if (this.radioGain) {
      this.rampParam(this.radioGain.gain, sliderToGain(this.radioVolume), now, rampSec);
    }
    this.updateAmbienceForState(this.activeMusicState, Math.max(rampSec, 0.06));
  }

  private updateMusicFilterForState(state: MusicState, rampSec: number): void {
    if (!this.ctx || !this.musicToneFilter) return;
    const now = this.ctx.currentTime;
    let cutoff = 7200;
    let q = 0.65;

    switch (state) {
      case 'silent':
      case 'hangar':
        cutoff = 4800;
        q = 0.7;
        break;
      case 'combat':
        cutoff = 8600 + this.styleIntensity * 3400;
        q = 0.65 + this.styleIntensity * 0.16;
        break;
      case 'boss':
        cutoff = 10800 + this.styleIntensity * 3200;
        q = 0.75 + this.styleIntensity * 0.14;
        break;
      case 'overdrive':
        cutoff = 16500;
        q = 0.9;
        break;
    }

    this.rampParam(this.musicToneFilter.frequency, cutoff, now, rampSec);
    this.rampParam(this.musicToneFilter.Q, q, now, rampSec);
  }

  private updateAmbienceForState(state: MusicState, rampSec: number): void {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;

    let stateLevel = 0;
    let windFreq = 350;
    let turbineFreq = 620;

    if (state === 'combat') {
      stateLevel = 0.062;
      windFreq = 360;
      turbineFreq = 620;
    } else if (state === 'boss') {
      stateLevel = 0.082;
      windFreq = 440;
      turbineFreq = 710;
    } else if (state === 'overdrive') {
      stateLevel = 0.105;
      windFreq = 580;
      turbineFreq = 840;
    }

    const sfxFactor = sliderToGain(this.sfxVolume);
    const targetGain = this.muted ? 0 : stateLevel * sfxFactor * this.ambienceScale;

    this.rampParam(this.ambienceGain.gain, targetGain, now, rampSec);
    if (this.ambienceWindFilter) {
      this.rampParam(this.ambienceWindFilter.frequency, windFreq, now, Math.max(rampSec, 0.25));
    }
    if (this.ambienceTurbineOsc) {
      this.rampParam(this.ambienceTurbineOsc.frequency, turbineFreq, now, Math.max(rampSec, 0.25));
    }
  }

  private swellMusic(durationSec: number): void {
    if (!this.ctx || !this.musicDuckGain || this.muted || this.hidden) return;
    const now = this.ctx.currentTime;
    if (now < this.duckHoldUntil + DUCK_RELEASE_SEC) return;

    const g = this.musicDuckGain.gain;
    this.cancelParam(g, now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(1.16, now + 0.12);
    g.setValueAtTime(1.16, now + durationSec);
    g.linearRampToValueAtTime(1.0, now + durationSec + 0.45);
  }

  private cancelParam(param: AudioParam, now: number): void {
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
  }

  private rampParam(param: AudioParam, target: number, now: number, rampSec: number): void {
    this.cancelParam(param, now);
    if (rampSec <= 0) {
      param.setValueAtTime(target, now);
    } else {
      param.linearRampToValueAtTime(target, now + rampSec);
    }
  }

  private isRateLimited(key: string, minIntervalSec: number, now: number): boolean {
    const prev = this.lastPlayed[key] ?? -999;
    if (now - prev < minIntervalSec) return true;
    this.lastPlayed[key] = now;
    return false;
  }

  private createNoiseSource(
    ctx: AudioContext,
    buffer: AudioBuffer,
    startTime: number,
    durationSec: number,
  ): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const maxOffset = Math.max(0, buffer.duration - durationSec - 0.05);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
    if (durationSec > buffer.duration - 0.08) {
      src.loop = true;
    }
    src.start(startTime, offset);
    src.stop(startTime + durationSec + 0.02);
    return src;
  }

  // ---------------------------------------------------------------------------
  // Adaptive 4-State Tactical Synthesizer BGM (Lookahead Scheduler)
  // ---------------------------------------------------------------------------

  private startScheduler(): void {
    if (
      this.schedulerTimer !== null ||
      !this.ctx ||
      this.muted ||
      this.hidden ||
      this.targetMusicState === 'silent'
    ) {
      return;
    }

    if (this.nextStepTime < this.ctx.currentTime) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }

    this.schedulerTimer = window.setInterval(() => {
      this.schedulerTick();
    }, SCHEDULER_INTERVAL_MS);
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private schedulerTick(): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || this.hidden || ctx.state !== 'running') {
      return;
    }
    if (this.targetMusicState === 'silent') {
      this.activeMusicState = 'silent';
      this.stopScheduler();
      return;
    }

    // Resync cleanly if the browser throttled timers so we never fire a catch-up burst
    if (this.nextStepTime < ctx.currentTime - 0.25) {
      this.nextStepTime = ctx.currentTime + 0.04;
    }

    const horizon = ctx.currentTime + LOOKAHEAD_SEC;
    while (this.nextStepTime < horizon) {
      this.applyQuantizedTransitionIfReady();
      if (this.activeMusicState === 'silent') break;

      const stepDur = this.getCurrentStepDuration();
      this.scheduleStep(ctx, this.activeMusicState, this.stepIndex, this.nextStepTime, stepDur);

      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % PHRASE_STEPS;
    }
  }

  private applyQuantizedTransitionIfReady(): void {
    if (this.targetMusicState === this.activeMusicState) return;

    const target = this.targetMusicState;
    const current = this.activeMusicState;

    if (target === 'silent') {
      this.activeMusicState = 'silent';
      this.stopScheduler();
      this.syncBusGains(0.35);
      this.updateAmbienceForState('silent', 0.45);
      return;
    }

    // Overdrive layers snap in on the next beat boundary for snappy gameplay feedback
    const isOverdriveToggle = target === 'overdrive' || current === 'overdrive';
    if (isOverdriveToggle) {
      if (this.stepIndex % 4 === 0) {
        this.activeMusicState = target;
        this.updateMusicFilterForState(target, 0.18);
        this.updateAmbienceForState(target, 0.35);
      }
      return;
    }

    // Launching from hangar into combat/boss snaps on the next half-bar; major changes on bar lines
    const quantizeMod = current === 'hangar' ? 8 : 16;
    if (this.stepIndex % quantizeMod === 0) {
      this.activeMusicState = target;
      this.stepIndex = 0;
      this.updateMusicFilterForState(target, 0.3);
      this.updateAmbienceForState(target, 0.5);
    }
  }

  private getCurrentStepDuration(): number {
    const baseState: 'hangar' | 'combat' | 'boss' =
      this.activeMusicState === 'overdrive'
        ? this.combatBase
        : this.activeMusicState === 'silent'
          ? 'hangar'
          : this.activeMusicState;
    return 60 / BPM_BY_STATE[baseState] / 4;
  }

  private scheduleStep(
    ctx: AudioContext,
    state: MusicState,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    if (!this.musicToneFilter || this.musicVolume <= 0) return;

    switch (state) {
      case 'hangar':
        this.scheduleHangarStep(ctx, step, time, stepDur);
        break;
      case 'combat':
        this.scheduleCombatStep(ctx, step, time, stepDur);
        break;
      case 'boss':
        this.scheduleBossStep(ctx, step, time, stepDur);
        break;
      case 'overdrive':
        if (this.combatBase === 'boss') {
          this.scheduleBossStep(ctx, step, time, stepDur);
        } else {
          this.scheduleCombatStep(ctx, step, time, stepDur);
        }
        this.scheduleOverdriveOverlay(ctx, step, time, stepDur);
        break;
      case 'silent':
        break;
    }
  }

  private scheduleHangarStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const bar = Math.floor(step / 16);
    const local = step % 16;

    // Wide filtered dark pad chord on every bar downbeat
    if (local === 0) {
      this.playSynthPadChord(ctx, HANGAR_CHORDS[bar], time, stepDur * 16, 0.036, 780);
    }

    // Moody low analog military briefing bass pulse (steady 8ths with breathing gap)
    if (local % 2 === 0 && local !== 14) {
      const root = HANGAR_BASS_ROOTS[bar];
      const octaveBoost = local === 6 || local === 12 ? 12 : 0;
      const accent = local === 0 || local === 8;
      this.playSynthBass(
        ctx,
        midiToFreq(root + octaveBoost),
        time,
        stepDur * 1.65,
        accent ? 0.145 : 0.105,
        accent ? 460 : 300,
      );
    }

    // Subtle heartbeat sub-pulse & muted radar tick
    if (local === 0 || local === 10) {
      this.playSynthKick(ctx, time, local === 0 ? 0.14 : 0.08, false);
    }
    if (local === 4 || local === 12) {
      this.playSynthHat(ctx, time, 0.025, 0.035);
    }

    // Sparse sonar radar ping harmonics with subtle echo
    const sonarMidi = HANGAR_SONAR_NOTES[step];
    if (sonarMidi !== undefined) {
      this.playSonarPing(ctx, midiToFreq(sonarMidi), time);
    }
  }

  private scheduleCombatStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const bar = Math.floor(step / 16);
    const local = step % 16;

    // Gluing tactical dark pad on bars 0 & 2
    if (local === 0) {
      this.playSynthPadChord(ctx, COMBAT_CHORDS[bar], time, stepDur * 16, 0.024, 1150);
    }

    // Driving 16th-note military synth bassline
    let bassMidi = COMBAT_BASS_ROOTS[bar];
    if (bar === 3 && local >= 8) {
      bassMidi = 45; // G2 -> A2 dominant lift
    }
    const isOctaveJump = local === 2 || local === 6 || local === 11 || local === 14;
    const isFifthJump = local === 15;
    const noteMidi = bassMidi + (isOctaveJump ? 12 : isFifthJump ? 7 : 0);
    const bassAccent = local % 4 === 0;
    this.playSynthBass(
      ctx,
      midiToFreq(noteMidi),
      time,
      stepDur * 0.88,
      bassAccent ? 0.165 : 0.125,
      bassAccent ? 980 : 620,
    );

    // Punchy synthesized kick
    if (
      local === 0 ||
      local === 4 ||
      local === 8 ||
      local === 10 ||
      local === 12 ||
      (bar === 3 && local === 14)
    ) {
      this.playSynthKick(ctx, time, local === 0 || local === 8 ? 0.24 : 0.19, false);
    }

    // Crisp snare on 2 & 4 + turnaround ghost fill
    if (local === 4 || local === 12) {
      this.playSynthSnare(ctx, time, 0.155, false);
    } else if (bar === 3 && (local === 14 || local === 15)) {
      this.playSynthSnare(ctx, time, 0.095, true);
    }

    // Driving 16th hi-hat groove
    const hatAccent = local % 4 === 2;
    const hatOpen = bar === 3 && local === 14;
    this.playSynthHat(
      ctx,
      time,
      hatAccent ? 0.055 : 0.028,
      hatOpen ? 0.11 : hatAccent ? 0.05 : 0.028,
    );

    // Rhythmic arpeggiated tension lead (syncopated pocket on 16ths)
    if (local !== 7 && local !== 13) {
      const arpMidi = COMBAT_ARP_BARS[bar][local];
      this.playArpNote(ctx, midiToFreq(arpMidi), time, stepDur * 0.92, local % 4 === 0 ? 0.085 : 0.06);
    }
  }

  private scheduleBossStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const bar = Math.floor(step / 16);
    const local = step % 16;

    // Bar 1 crash + sub-bass drops on Bar 1 & Bar 3
    if (step === 0) {
      this.playSynthCrash(ctx, time, 0.11);
      this.playSubDrop(ctx, time, 96, 34, 0.72, 0.22);
    } else if (step === 32) {
      this.playSynthCrash(ctx, time, 0.085);
      this.playSubDrop(ctx, time, 88, 36, 0.58, 0.18);
    }

    // Dramatic brass-pad chord bed
    if (local === 0) {
      this.playSynthPadChord(ctx, BOSS_CHORDS[bar], time, stepDur * 16, 0.026, 1550);
    }

    // Relentless double-time 16th bassline
    const bassRoot = BOSS_BASS_ROOTS[bar];
    const octaveStep = local % 4 === 2 || local === 11 || local === 15;
    this.playSynthBass(
      ctx,
      midiToFreq(bassRoot + (octaveStep ? 12 : 0)),
      time,
      stepDur * 0.85,
      local % 4 === 0 ? 0.17 : 0.135,
      local % 4 === 0 ? 1250 : 820,
    );

    // Intense double-time kick pattern
    if (
      local === 0 ||
      local === 2 ||
      local === 4 ||
      local === 6 ||
      local === 8 ||
      local === 10 ||
      local === 12 ||
      local === 14
    ) {
      this.playSynthKick(ctx, time, local % 4 === 0 ? 0.25 : 0.165, true);
    }

    // Aggressive snare on beats 2 & 4 + Bar 4 double-time military snare roll
    if (local === 4 || local === 12) {
      this.playSynthSnare(ctx, time, 0.175, false);
    } else if (bar === 3 && local >= 10) {
      const ramp = 0.08 + ((local - 10) / 6) * 0.095;
      this.playSynthSnare(ctx, time, ramp, true);
    } else if (local === 7 || local === 15) {
      this.playSynthSnare(ctx, time, 0.07, true);
    }

    // Fast 16th hats
    this.playSynthHat(
      ctx,
      time,
      local % 2 === 0 ? 0.058 : 0.036,
      local === 14 ? 0.12 : 0.035,
    );

    // Aggressive Ace Combat-style saw-brass heroic lead melody with octave harmonies
    const brassNote = BOSS_BRASS_MELODY[step];
    if (brassNote) {
      this.playBrassLeadNote(
        ctx,
        brassNote.midi,
        time,
        stepDur * brassNote.steps * 0.96,
        brassNote.accent === true,
      );
    }
  }

  private scheduleOverdriveOverlay(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const local = step % 16;

    // Extra air-shimmer ride pulse on offbeats
    if (local % 2 === 1) {
      this.playSynthHat(ctx, time, 0.038, 0.055);
    }

    // Shimmering high-octave hero counter-melody
    const shimmer = OVERDRIVE_SHIMMER[step];
    if (shimmer) {
      this.playOverdriveLeadNote(
        ctx,
        shimmer.midi,
        time,
        stepDur * shimmer.steps * 0.94,
        shimmer.accent === true,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Music Synthesizer Voices (all routed -> musicToneFilter -> MusicGain)
  // ---------------------------------------------------------------------------

  private playSynthKick(ctx: AudioContext, time: number, level: number, tight: boolean): void {
    if (!this.musicToneFilter) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const dur = tight ? 0.12 : 0.16;
    osc.frequency.setValueAtTime(tight ? 165 : 148, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.048);
    osc.frequency.exponentialRampToValueAtTime(36, time + dur);

    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.musicToneFilter);
    osc.start(time);
    osc.stop(time + dur + 0.01);

    // Subtle beater click for punch on small speakers
    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1400, time);
    click.frequency.exponentialRampToValueAtTime(220, time + 0.016);
    clickGain.gain.setValueAtTime(level * 0.28, time);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);
    click.connect(clickGain);
    clickGain.connect(this.musicToneFilter);
    click.start(time);
    click.stop(time + 0.022);
  }

  private playSynthSnare(ctx: AudioContext, time: number, level: number, ghost: boolean): void {
    if (!this.musicToneFilter || !this.whiteNoiseBuffer) return;

    const dur = ghost ? 0.075 : 0.135;
    const noise = this.createNoiseSource(ctx, this.whiteNoiseBuffer, time, dur);
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = ghost ? 2200 : 1450;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(level, time);
    nGain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(hpf);
    hpf.connect(nGain);
    nGain.connect(this.musicToneFilter);

    // Snare shell body tone
    if (!ghost) {
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(210, time);
      body.frequency.exponentialRampToValueAtTime(118, time + 0.06);
      bGain.gain.setValueAtTime(level * 0.72, time);
      bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);
      body.connect(bGain);
      bGain.connect(this.musicToneFilter);
      body.start(time);
      body.stop(time + 0.082);
    }
  }

  private playSynthHat(ctx: AudioContext, time: number, level: number, dur: number): void {
    if (!this.musicToneFilter || !this.whiteNoiseBuffer) return;

    const noise = this.createNoiseSource(ctx, this.whiteNoiseBuffer, time, dur);
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 7600;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(hpf);
    hpf.connect(gain);
    gain.connect(this.musicToneFilter);
  }

  private playSynthCrash(ctx: AudioContext, time: number, level: number): void {
    if (!this.musicToneFilter || !this.whiteNoiseBuffer) return;

    const dur = 0.75;
    const noise = this.createNoiseSource(ctx, this.whiteNoiseBuffer, time, dur);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 5400;
    bpf.Q.value = 0.75;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(bpf);
    bpf.connect(gain);
    gain.connect(this.musicToneFilter);
  }

  private playSynthBass(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    level: number,
    cutoff: number,
  ): void {
    if (!this.musicToneFilter) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(110, cutoff * 0.26), time + dur);
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicToneFilter);
    osc.start(time);
    osc.stop(time + dur + 0.015);
  }

  private playSynthPadChord(
    ctx: AudioContext,
    midis: readonly number[],
    time: number,
    dur: number,
    perVoiceLevel: number,
    peakCutoff: number,
  ): void {
    if (!this.musicToneFilter) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(peakCutoff * 0.45, time);
    filter.frequency.linearRampToValueAtTime(peakCutoff, time + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(peakCutoff * 0.5, time + dur);
    filter.Q.value = 0.85;

    const env = ctx.createGain();
    const attack = Math.min(0.32, dur * 0.22);
    const release = 0.42;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(perVoiceLevel, time + attack);
    env.gain.setValueAtTime(perVoiceLevel * 0.85, time + Math.max(attack + 0.05, dur - 0.1));
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + release);

    filter.connect(env);
    env.connect(this.musicToneFilter);

    for (let i = 0; i < midis.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midis[i]), time);
      osc.detune.setValueAtTime(i % 2 === 0 ? -5 : 5, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + release + 0.02);
    }
  }

  private playSonarPing(ctx: AudioContext, freq: number, time: number): void {
    if (!this.musicToneFilter) return;

    const echoes = [
      { delay: 0, gain: 0.055, dur: 0.48 },
      { delay: 0.28, gain: 0.024, dur: 0.36 },
      { delay: 0.56, gain: 0.011, dur: 0.28 },
    ];
    for (const e of echoes) {
      const t = time + e.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(e.gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + e.dur);
      osc.connect(g);
      g.connect(this.musicToneFilter);
      osc.start(t);
      osc.stop(t + e.dur + 0.015);
    }
  }

  private playArpNote(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    level: number,
  ): void {
    if (!this.musicToneFilter) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, time);
    filter.frequency.exponentialRampToValueAtTime(720, time + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicToneFilter);
    osc.start(time);
    osc.stop(time + dur + 0.015);
  }

  private playBrassLeadNote(
    ctx: AudioContext,
    midi: number,
    time: number,
    dur: number,
    accent: boolean,
  ): void {
    if (!this.musicToneFilter) return;

    const baseFreq = midiToFreq(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const peakCut = accent ? 3900 : 2900;
    filter.frequency.setValueAtTime(620, time);
    filter.frequency.linearRampToValueAtTime(peakCut, time + 0.028);
    filter.frequency.exponentialRampToValueAtTime(1450, time + Math.max(0.06, dur));
    filter.Q.value = 1.4;

    const env = ctx.createGain();
    const peakGain = accent ? 0.115 : 0.092;
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + 0.018);
    env.gain.setValueAtTime(peakGain * 0.84, time + Math.max(0.025, dur * 0.78));
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.07);

    filter.connect(env);
    env.connect(this.musicToneFilter);

    // Dual detuned saw-brass lead + octave lower horn support
    const detunes = [-7, 7];
    for (const d of detunes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, time);
      osc.detune.setValueAtTime(d, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.085);
    }

    // Octave harmony reinforcement (lower horn body, plus high octave glint on climax accents)
    const lowerHorn = ctx.createOscillator();
    const lowerGain = ctx.createGain();
    lowerHorn.type = 'sawtooth';
    lowerHorn.frequency.setValueAtTime(baseFreq * 0.5, time);
    lowerGain.gain.value = 0.45;
    lowerHorn.connect(lowerGain);
    lowerGain.connect(filter);
    lowerHorn.start(time);
    lowerHorn.stop(time + dur + 0.085);

    if (accent && midi >= 74) {
      const upperGlint = ctx.createOscillator();
      const upperGain = ctx.createGain();
      upperGlint.type = 'triangle';
      upperGlint.frequency.setValueAtTime(baseFreq * 2, time);
      upperGain.gain.value = 0.25;
      upperGlint.connect(upperGain);
      upperGain.connect(filter);
      upperGlint.start(time);
      upperGlint.stop(time + dur + 0.085);
    }
  }

  private playSubDrop(
    ctx: AudioContext,
    time: number,
    startFreq: number,
    endFreq: number,
    dur: number,
    level: number,
  ): void {
    if (!this.musicToneFilter) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.musicToneFilter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playOverdriveLeadNote(
    ctx: AudioContext,
    midi: number,
    time: number,
    dur: number,
    accent: boolean,
  ): void {
    if (!this.musicToneFilter) return;

    const freq = midiToFreq(midi);
    const level = accent ? 0.082 : 0.058;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(accent ? 6800 : 4800, time);
    filter.frequency.exponentialRampToValueAtTime(1900, time + dur + 0.08);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.12);

    filter.connect(env);
    env.connect(this.musicToneFilter);

    const mainOsc = ctx.createOscillator();
    mainOsc.type = 'square';
    mainOsc.frequency.setValueAtTime(freq, time);
    mainOsc.detune.setValueAtTime(-4, time);
    mainOsc.connect(filter);
    mainOsc.start(time);
    mainOsc.stop(time + dur + 0.14);

    const shimmerOsc = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.setValueAtTime(freq * 1.5, time); // crisp 5th harmonic sparkle
    shimmerGain.gain.value = 0.28;
    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(filter);
    shimmerOsc.start(time);
    shimmerOsc.stop(time + dur + 0.14);
  }

  // ---------------------------------------------------------------------------
  // Layered, Pitch-Varied Tactical Military SFX
  // ---------------------------------------------------------------------------

  public playCannon(style: CannonSoundStyle | boolean = 'normal'): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.whiteNoiseBuffer || !this.pinkNoiseBuffer) return;

    const mode: CannonSoundStyle =
      style === true ? 'heavy' : style === false ? 'normal' : style;
    const now = ctx.currentTime;
    const rateKey = mode === 'wingman' ? 'cannon_wingman' : 'cannon_player';
    const minGap = mode === 'wingman' ? 0.085 : mode === 'heavy' ? 0.062 : 0.052;
    if (this.isRateLimited(rateKey, minGap, now)) return;

    const p = jitter(1, 0.065);
    const v = jitter(1, 0.08);

    if (mode === 'laser') {
      // Focused high-tech rail/laser pulse
      const railOsc = ctx.createOscillator();
      const railFilter = ctx.createBiquadFilter();
      const railGain = ctx.createGain();
      railOsc.type = 'sawtooth';
      railOsc.frequency.setValueAtTime(1480 * p, now);
      railOsc.frequency.exponentialRampToValueAtTime(340 * p, now + 0.06);

      railFilter.type = 'bandpass';
      railFilter.frequency.setValueAtTime(2400 * p, now);
      railFilter.frequency.exponentialRampToValueAtTime(920 * p, now + 0.06);
      railFilter.Q.value = 2.0;

      railGain.gain.setValueAtTime(0.095 * v, now);
      railGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.064);

      railOsc.connect(railFilter);
      railFilter.connect(railGain);
      railGain.connect(this.sfxGain);
      railOsc.start(now);
      railOsc.stop(now + 0.068);

      const coreOsc = ctx.createOscillator();
      const coreGain = ctx.createGain();
      coreOsc.type = 'sine';
      coreOsc.frequency.setValueAtTime(2220 * p, now);
      coreOsc.frequency.exponentialRampToValueAtTime(780 * p, now + 0.048);
      coreGain.gain.setValueAtTime(0.075 * v, now);
      coreGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
      coreOsc.connect(coreGain);
      coreGain.connect(this.sfxGain);
      coreOsc.start(now);
      coreOsc.stop(now + 0.056);

      const snap = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.02);
      const snapHpf = ctx.createBiquadFilter();
      snapHpf.type = 'highpass';
      snapHpf.frequency.value = 4600 * p;
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.055 * v, now);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
      snap.connect(snapHpf);
      snapHpf.connect(snapGain);
      snapGain.connect(this.sfxGain);
      return;
    }

    if (mode === 'wingman') {
      // Lighter auxiliary burst sitting behind main cannon
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420 * p, now);
      osc.frequency.exponentialRampToValueAtTime(125 * p, now + 0.036);
      gain.gain.setValueAtTime(0.062 * v, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.044);

      const snap = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.022);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 2600 * p;
      bpf.Q.value = 1.6;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.042 * v, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
      snap.connect(bpf);
      bpf.connect(nGain);
      nGain.connect(this.sfxGain);
      return;
    }

    if (mode === 'heavy') {
      // Heavy piercing vulcan thump + brassy transient crack
      const body = ctx.createOscillator();
      const bodyFilter = ctx.createBiquadFilter();
      const bodyGain = ctx.createGain();
      body.type = 'sawtooth';
      body.frequency.setValueAtTime(215 * p, now);
      body.frequency.exponentialRampToValueAtTime(56 * p, now + 0.068);
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.setValueAtTime(1150 * p, now);
      bodyFilter.frequency.exponentialRampToValueAtTime(240, now + 0.068);
      bodyGain.gain.setValueAtTime(0.15 * v, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);
      body.connect(bodyFilter);
      bodyFilter.connect(bodyGain);
      bodyGain.connect(this.sfxGain);
      body.start(now);
      body.stop(now + 0.076);

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(125 * p, now);
      sub.frequency.exponentialRampToValueAtTime(44 * p, now + 0.062);
      subGain.gain.setValueAtTime(0.13 * v, now);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.066);
      sub.connect(subGain);
      subGain.connect(this.sfxGain);
      sub.start(now);
      sub.stop(now + 0.07);

      const crack = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.044);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 1850 * p;
      bpf.Q.value = 1.6;
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.105 * v, now);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.044);
      crack.connect(bpf);
      bpf.connect(crackGain);
      crackGain.connect(this.sfxGain);
      return;
    }

    // 'normal': crisp 30mm rotary thump + metallic transient snap
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(295 * p, now);
    thump.frequency.exponentialRampToValueAtTime(76 * p, now + 0.046);
    thumpGain.gain.setValueAtTime(0.125 * v, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    thump.connect(thumpGain);
    thumpGain.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.054);

    // Metallic bolt transient snap
    const snap = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.024);
    const snapHpf = ctx.createBiquadFilter();
    snapHpf.type = 'highpass';
    snapHpf.frequency.value = 2500 * p;
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.09 * v, now);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
    snap.connect(snapHpf);
    snapHpf.connect(snapGain);
    snapGain.connect(this.sfxGain);

    // Short muzzle bark
    const bark = this.createNoiseSource(ctx, this.pinkNoiseBuffer, now, 0.04);
    const barkBpf = ctx.createBiquadFilter();
    barkBpf.type = 'bandpass';
    barkBpf.frequency.value = 960 * p;
    barkBpf.Q.value = 1.3;
    const barkGain = ctx.createGain();
    barkGain.gain.setValueAtTime(0.075 * v, now);
    barkGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    bark.connect(barkBpf);
    barkBpf.connect(barkGain);
    barkGain.connect(this.sfxGain);
  }

  public playRadarLock(lockIndex: number): void {
    if (this.radioVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.radioGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('lock', 0.042, now)) return;

    const idx = Math.max(0, Math.min(LOCK_SCALE_SEMIS.length - 1, Math.floor(lockIndex)));
    const baseFreq = midiToFreq(74 + LOCK_SCALE_SEMIS[idx]) * jitter(1, 0.015);
    const v = jitter(1, 0.06);

    // Crisp dual-harmonic military FCS lock chirp
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.setValueAtTime(baseFreq * 1.1225, now + 0.028);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095 * v, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.088);

    osc.connect(gain);
    gain.connect(this.radioGain);
    osc.start(now);
    osc.stop(now + 0.094);

    // Subtle fifth harmonic glint
    const harm = ctx.createOscillator();
    const hGain = ctx.createGain();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(baseFreq * 1.5, now + 0.028);
    hGain.gain.setValueAtTime(0.026 * v, now + 0.028);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    harm.connect(hGain);
    hGain.connect(this.radioGain);
    harm.start(now + 0.028);
    harm.stop(now + 0.09);

    // Tiny FCS latch click
    const tick = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.012);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 3600;
    bpf.Q.value = 2.4;
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.045 * v, now);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);
    tick.connect(bpf);
    bpf.connect(tGain);
    tGain.connect(this.radioGain);
  }

  public playMissileSalvo(count: number): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('salvo', 0.08, now)) return;

    const bursts = Math.min(6, Math.max(1, Math.ceil(count / 2)));
    for (let i = 0; i < bursts; i++) {
      const t = now + i * (0.044 + Math.random() * 0.01);
      const p = jitter(1, 0.07);
      const v = jitter(1, 0.07) * (1 - i * 0.07);

      // Low solid-rocket ignition thump
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(168 * p, t);
      thump.frequency.exponentialRampToValueAtTime(46 * p, t + 0.075);
      thumpGain.gain.setValueAtTime(0.145 * v, t);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.082);
      thump.connect(thumpGain);
      thumpGain.connect(this.sfxGain);
      thump.start(t);
      thump.stop(t + 0.086);

      // Staggered solid-rocket ignition whoosh
      const whoosh = this.createNoiseSource(ctx, this.pinkNoiseBuffer, t, 0.24);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.setValueAtTime(680 * p, t);
      bpf.frequency.exponentialRampToValueAtTime(1950 * p, t + 0.065);
      bpf.frequency.exponentialRampToValueAtTime(720 * p, t + 0.23);
      bpf.Q.value = 1.35;

      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.001, t);
      wGain.gain.linearRampToValueAtTime(0.155 * v, t + 0.018);
      wGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      whoosh.connect(bpf);
      bpf.connect(wGain);
      wGain.connect(this.sfxGain);

      // High exhaust hiss tail
      const hiss = this.createNoiseSource(ctx, this.whiteNoiseBuffer, t, 0.14);
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 2900 * p;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.055 * v, t);
      hGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      hiss.connect(hpf);
      hpf.connect(hGain);
      hGain.connect(this.sfxGain);
    }
  }

  public playFlareRoll(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('flare', 0.12, now)) return;

    const p = jitter(1, 0.05);

    // Afterburner airframe roll whoosh
    const whoosh = this.createNoiseSource(ctx, this.pinkNoiseBuffer, now, 0.44);
    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.setValueAtTime(260 * p, now);
    wFilter.frequency.exponentialRampToValueAtTime(1120 * p, now + 0.15);
    wFilter.frequency.exponentialRampToValueAtTime(290 * p, now + 0.42);
    wFilter.Q.value = 1.1;

    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.001, now);
    wGain.gain.linearRampToValueAtTime(0.19, now + 0.08);
    wGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

    whoosh.connect(wFilter);
    wFilter.connect(wGain);
    wGain.connect(this.sfxGain);

    // Turbine Doppler sweep
    const jetOsc = ctx.createOscillator();
    const jetFilter = ctx.createBiquadFilter();
    const jetGain = ctx.createGain();
    jetOsc.type = 'sawtooth';
    jetOsc.frequency.setValueAtTime(175 * p, now);
    jetOsc.frequency.exponentialRampToValueAtTime(380 * p, now + 0.14);
    jetOsc.frequency.exponentialRampToValueAtTime(140 * p, now + 0.36);

    jetFilter.type = 'lowpass';
    jetFilter.frequency.value = 680;
    jetGain.gain.setValueAtTime(0.001, now);
    jetGain.gain.linearRampToValueAtTime(0.068, now + 0.05);
    jetGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.37);

    jetOsc.connect(jetFilter);
    jetFilter.connect(jetGain);
    jetGain.connect(this.sfxGain);
    jetOsc.start(now);
    jetOsc.stop(now + 0.38);

    // Staggered magnesium flare dispenser pops
    for (let i = 0; i < 5; i++) {
      const t = now + 0.02 + i * 0.052;
      const fp = jitter(1, 0.07);
      const fv = jitter(1, 0.08) * (1 - i * 0.06);

      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      popOsc.type = 'triangle';
      popOsc.frequency.setValueAtTime((720 - i * 38) * fp, t);
      popOsc.frequency.exponentialRampToValueAtTime(145 * fp, t + 0.036);
      popGain.gain.setValueAtTime(0.105 * fv, t);
      popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
      popOsc.connect(popGain);
      popGain.connect(this.sfxGain);
      popOsc.start(t);
      popOsc.stop(t + 0.046);

      // Magnesium flare crackle sizzle
      const sizzle = this.createNoiseSource(ctx, this.whiteNoiseBuffer, t, 0.095);
      const sBpf = ctx.createBiquadFilter();
      sBpf.type = 'bandpass';
      sBpf.frequency.value = 3400 * fp;
      sBpf.Q.value = 1.9;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.082 * fv, t);
      sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      sizzle.connect(sBpf);
      sBpf.connect(sGain);
      sGain.connect(this.sfxGain);
    }
  }

  public playGraze(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('graze', 0.048, now)) return;

    const p = jitter(1, 0.06);
    const v = jitter(1, 0.07);

    // Tight electric static zip
    const zip = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.046);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(3500 * p, now);
    bpf.frequency.exponentialRampToValueAtTime(6800 * p, now + 0.044);
    bpf.Q.value = 2.6;
    const zGain = ctx.createGain();
    zGain.gain.setValueAtTime(0.08 * v, now);
    zGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.046);
    zip.connect(bpf);
    bpf.connect(zGain);
    zGain.connect(this.sfxGain);

    // Ascending harmonic chime
    const chime = ctx.createOscillator();
    const cGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(1174.66 * p, now);
    chime.frequency.exponentialRampToValueAtTime(1760 * p, now + 0.062);
    cGain.gain.setValueAtTime(0.085 * v, now);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);
    chime.connect(cGain);
    cGain.connect(this.sfxGain);
    chime.start(now);
    chime.stop(now + 0.076);

    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(2349.32 * p, now + 0.012);
    oGain.gain.setValueAtTime(0.032 * v, now + 0.012);
    oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    overtone.connect(oGain);
    oGain.connect(this.sfxGain);
    overtone.start(now + 0.012);
    overtone.stop(now + 0.09);
  }

  public playCiws(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('ciws', 0.045, now)) return;

    const p = jitter(1, 0.075);
    const v = jitter(1, 0.08);

    // Two tight micro-pulses for rotary point-defense burp/spark
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.017;
      const osc = ctx.createOscillator();
      const bpf = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1950 * p, t);
      osc.frequency.exponentialRampToValueAtTime(620 * p, t + 0.022);

      bpf.type = 'bandpass';
      bpf.frequency.value = 2400 * p;
      bpf.Q.value = 2.0;

      gain.gain.setValueAtTime(0.068 * v, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);

      osc.connect(bpf);
      bpf.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.028);
    }

    const spark = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.024);
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 4200 * p;
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.052 * v, now);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
    spark.connect(hpf);
    hpf.connect(sGain);
    sGain.connect(this.sfxGain);
  }

  public playExplosion(scale: 'small' | 'medium' | 'boss'): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    const pinkNoise = this.pinkNoiseBuffer;
    const whiteNoise = this.whiteNoiseBuffer;
    if (!ctx || !sfxGain || !pinkNoise || !whiteNoise) return;

    const now = ctx.currentTime;
    const minGap = scale === 'small' ? 0.055 : scale === 'medium' ? 0.075 : 0.1;
    if (this.isRateLimited(`exp_${scale}`, minGap, now)) return;

    const p = jitter(1, 0.07);
    const v = jitter(1, 0.07);

    // Layer 1: Sub-bass boom
    const subDur = scale === 'boss' ? 0.85 : scale === 'medium' ? 0.26 : 0.12;
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(
      (scale === 'boss' ? 96 : scale === 'medium' ? 118 : 140) * p,
      now,
    );
    subOsc.frequency.exponentialRampToValueAtTime(
      scale === 'boss' ? 26 : scale === 'medium' ? 34 : 44,
      now + subDur,
    );
    subGain.gain.setValueAtTime(
      (scale === 'boss' ? 0.34 : scale === 'medium' ? 0.23 : 0.15) * v,
      now,
    );
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + subDur);
    subOsc.connect(subGain);
    subGain.connect(sfxGain);
    subOsc.start(now);
    subOsc.stop(now + subDur + 0.02);

    // Layer 2: Filtered fireball roar (pink noise)
    const roarDur = scale === 'boss' ? 1.05 : scale === 'medium' ? 0.36 : 0.18;
    const roar = this.createNoiseSource(ctx, pinkNoise, now, roarDur);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(
      (scale === 'boss' ? 820 : scale === 'medium' ? 1120 : 1420) * p,
      now,
    );
    lpf.frequency.exponentialRampToValueAtTime(scale === 'boss' ? 75 : 130, now + roarDur);

    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(
      (scale === 'boss' ? 0.31 : scale === 'medium' ? 0.22 : 0.145) * v,
      now,
    );
    rGain.gain.exponentialRampToValueAtTime(0.0001, now + roarDur);
    roar.connect(lpf);
    lpf.connect(rGain);
    rGain.connect(sfxGain);

    // Layer 3: High-frequency crackle / shrapnel snap
    const crackDur = scale === 'boss' ? 0.55 : scale === 'medium' ? 0.2 : 0.065;
    const crack = this.createNoiseSource(ctx, whiteNoise, now, crackDur);
    const cBpf = ctx.createBiquadFilter();
    cBpf.type = 'bandpass';
    cBpf.frequency.value = (scale === 'boss' ? 1650 : 2200) * p;
    cBpf.Q.value = 1.25;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(
      (scale === 'boss' ? 0.15 : scale === 'medium' ? 0.1 : 0.065) * v,
      now,
    );
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + crackDur);
    crack.connect(cBpf);
    cBpf.connect(cGain);
    cGain.connect(sfxGain);

    // Layer 4 (Boss only): Secondary staggered metallic hull detonations + subtle music dip
    if (scale === 'boss') {
      this.duckMusic(0.75, -6);
      const offsets = [0.14, 0.31, 0.5];
      offsets.forEach((delay, idx) => {
        const t = now + delay;
        const bp = jitter(1, 0.08);

        const metal = ctx.createOscillator();
        const mFilter = ctx.createBiquadFilter();
        const mGain = ctx.createGain();
        metal.type = 'sawtooth';
        metal.frequency.setValueAtTime((240 - idx * 35) * bp, t);
        metal.frequency.exponentialRampToValueAtTime(58 * bp, t + 0.32);

        mFilter.type = 'bandpass';
        mFilter.frequency.value = (540 - idx * 75) * bp;
        mFilter.Q.value = 3.2;

        mGain.gain.setValueAtTime(0.14 - idx * 0.025, t);
        mGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

        metal.connect(mFilter);
        mFilter.connect(mGain);
        mGain.connect(sfxGain);
        metal.start(t);
        metal.stop(t + 0.36);

        const blast = this.createNoiseSource(ctx, pinkNoise, t, 0.38);
        const bLpf = ctx.createBiquadFilter();
        bLpf.type = 'lowpass';
        bLpf.frequency.setValueAtTime(980 * bp, t);
        bLpf.frequency.exponentialRampToValueAtTime(110, t + 0.38);
        const bGain = ctx.createGain();
        bGain.gain.setValueAtTime(0.19 - idx * 0.035, t);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
        blast.connect(bLpf);
        bLpf.connect(bGain);
        bGain.connect(sfxGain);
      });
    }
  }

  public playHit(shielded: boolean): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.whiteNoiseBuffer || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('hit', 0.07, now)) return;

    const p = jitter(1, 0.06);
    const v = jitter(1, 0.06);

    if (shielded) {
      // Crystalline phase-deflection ping
      const primary = ctx.createOscillator();
      const pGain = ctx.createGain();
      primary.type = 'sine';
      primary.frequency.setValueAtTime(860 * p, now);
      primary.frequency.exponentialRampToValueAtTime(1240 * p, now + 0.022);
      primary.frequency.exponentialRampToValueAtTime(680 * p, now + 0.19);
      pGain.gain.setValueAtTime(0.145 * v, now);
      pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      primary.connect(pGain);
      pGain.connect(this.sfxGain);
      primary.start(now);
      primary.stop(now + 0.21);

      const crystal = ctx.createOscillator();
      const cGain = ctx.createGain();
      crystal.type = 'triangle';
      crystal.frequency.setValueAtTime(1760 * p, now);
      crystal.frequency.exponentialRampToValueAtTime(1320 * p, now + 0.14);
      cGain.gain.setValueAtTime(0.072 * v, now);
      cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      crystal.connect(cGain);
      cGain.connect(this.sfxGain);
      crystal.start(now);
      crystal.stop(now + 0.16);

      const shimmer = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.065);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 3900 * p;
      bpf.Q.value = 3.2;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.06 * v, now);
      sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      shimmer.connect(bpf);
      bpf.connect(sGain);
      sGain.connect(this.sfxGain);
      return;
    }

    // Heavy metallic hull impact + deep cabin thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(148 * p, now);
    thud.frequency.exponentialRampToValueAtTime(38 * p, now + 0.19);
    thudGain.gain.setValueAtTime(0.26 * v, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    thud.connect(thudGain);
    thudGain.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.21);

    // Metallic hull clang partials
    const clangFilter = ctx.createBiquadFilter();
    clangFilter.type = 'bandpass';
    clangFilter.frequency.value = 720 * p;
    clangFilter.Q.value = 2.4;
    const clangGain = ctx.createGain();
    clangGain.gain.setValueAtTime(0.135 * v, now);
    clangGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    clangFilter.connect(clangGain);
    clangGain.connect(this.sfxGain);

    for (const ratio of [1, 1.57]) {
      const osc = ctx.createOscillator();
      osc.type = ratio === 1 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(275 * ratio * p, now);
      osc.frequency.exponentialRampToValueAtTime(140 * ratio * p, now + 0.15);
      osc.connect(clangFilter);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Hull crunch noise
    const crunch = this.createNoiseSource(ctx, this.pinkNoiseBuffer, now, 0.16);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1650 * p, now);
    lpf.frequency.exponentialRampToValueAtTime(220, now + 0.16);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.175 * v, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    crunch.connect(lpf);
    lpf.connect(nGain);
    nGain.connect(this.sfxGain);
  }

  public playAwacsBeep(level: AwacsMessage['level'] = 'info'): void {
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.radioVhfFilter || !this.radioNoiseBuffer) return;
    if (this.radioVolume <= 0) {
      if (level === 'alert') this.duckMusic(0.95);
      else if (level === 'enemy') this.duckMusic(0.8);
      return;
    }

    const now = ctx.currentTime;
    const minGap = level === 'alert' ? 0.08 : 0.12;
    if (this.isRateLimited('awacs', minGap, now)) return;

    const p = jitter(1, 0.02);

    // Opening VHF squelch burst
    const squelchOpen = this.createNoiseSource(ctx, this.radioNoiseBuffer, now, 0.026);
    const sqGain = ctx.createGain();
    sqGain.gain.setValueAtTime(0.11, now);
    sqGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    squelchOpen.connect(sqGain);
    sqGain.connect(this.radioVhfFilter);

    type ToneStep = { freq: number; dur: number; type: OscillatorType; gain: number };
    let seq: ToneStep[];

    switch (level) {
      case 'alert':
        this.duckMusic(0.95);
        seq = [
          { freq: 1568, dur: 0.045, type: 'triangle', gain: 0.14 },
          { freq: 1568, dur: 0.045, type: 'triangle', gain: 0.14 },
          { freq: 1976, dur: 0.075, type: 'triangle', gain: 0.15 },
        ];
        break;
      case 'enemy':
        this.duckMusic(0.8);
        seq = [
          { freq: 784, dur: 0.055, type: 'sawtooth', gain: 0.11 },
          { freq: 622, dur: 0.06, type: 'sawtooth', gain: 0.11 },
          { freq: 494, dur: 0.085, type: 'sawtooth', gain: 0.12 },
        ];
        break;
      case 'warn':
        seq = [
          { freq: 1320, dur: 0.05, type: 'triangle', gain: 0.12 },
          { freq: 988, dur: 0.075, type: 'triangle', gain: 0.12 },
        ];
        break;
      case 'ace':
        seq = [
          { freq: 988, dur: 0.045, type: 'sine', gain: 0.12 },
          { freq: 1318, dur: 0.045, type: 'sine', gain: 0.12 },
          { freq: 1568, dur: 0.07, type: 'sine', gain: 0.13 },
        ];
        break;
      case 'synergy':
        seq = [
          { freq: 880, dur: 0.045, type: 'sine', gain: 0.12 },
          { freq: 1175, dur: 0.045, type: 'sine', gain: 0.12 },
          { freq: 1760, dur: 0.08, type: 'sine', gain: 0.13 },
        ];
        break;
      case 'info':
      default:
        seq = [
          { freq: 1180, dur: 0.046, type: 'sine', gain: 0.11 },
          { freq: 1480, dur: 0.064, type: 'sine', gain: 0.115 },
        ];
        break;
    }

    let cursor = now + 0.022;
    for (const step of seq) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = step.type;
      osc.frequency.setValueAtTime(step.freq * p, cursor);
      g.gain.setValueAtTime(0.001, cursor);
      g.gain.linearRampToValueAtTime(step.gain, cursor + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, cursor + step.dur);
      osc.connect(g);
      g.connect(this.radioVhfFilter);
      osc.start(cursor);
      osc.stop(cursor + step.dur + 0.008);
      cursor += step.dur + 0.012;
    }

    // Closing VHF squelch tail click
    const squelchClose = this.createNoiseSource(ctx, this.radioNoiseBuffer, cursor, 0.02);
    const sqCloseGain = ctx.createGain();
    sqCloseGain.gain.setValueAtTime(0.065, cursor);
    sqCloseGain.gain.exponentialRampToValueAtTime(0.0001, cursor + 0.02);
    squelchClose.connect(sqCloseGain);
    sqCloseGain.connect(this.radioVhfFilter);
  }

  public playUiClick(): void {
    if (this.radioVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.radioGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('ui_click', 0.032, now)) return;

    const p = jitter(1, 0.055);
    const v = jitter(1, 0.06);

    // Crisp tactile avionics switch impulse
    const clickNoise = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.014);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 3200 * p;
    bpf.Q.value = 2.4;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.1 * v, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
    clickNoise.connect(bpf);
    bpf.connect(nGain);
    nGain.connect(this.radioGain);

    const detent = ctx.createOscillator();
    const dGain = ctx.createGain();
    detent.type = 'triangle';
    detent.frequency.setValueAtTime(1420 * p, now);
    detent.frequency.exponentialRampToValueAtTime(580 * p, now + 0.013);
    dGain.gain.setValueAtTime(0.065 * v, now);
    dGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
    detent.connect(dGain);
    dGain.connect(this.radioGain);
    detent.start(now);
    detent.stop(now + 0.018);
  }

  public playUpgradeConfirm(): void {
    if (this.radioVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const radioGain = this.radioGain;
    if (!ctx || !radioGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('upgrade_confirm', 0.06, now)) return;

    // Tactile switch latch click
    const latch = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.016);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 2900;
    bpf.Q.value = 2.2;
    const lGain = ctx.createGain();
    lGain.gain.setValueAtTime(0.09, now);
    lGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
    latch.connect(bpf);
    bpf.connect(lGain);
    lGain.connect(radioGain);

    // Ascending D-major/fifth tactical confirmation chime
    const freqs = [587.33, 880, 1174.66];
    freqs.forEach((f, idx) => {
      const t = now + 0.01 + idx * 0.052;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 2 ? 0.11 : 0.09, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.165);
      osc.connect(gain);
      gain.connect(radioGain);
      osc.start(t);
      osc.stop(t + 0.175);
    });
  }

  public playPickup(kind: PickupKind): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    if (!ctx || !sfxGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('pickup', 0.055, now)) return;

    const p = jitter(1, 0.04);
    const v = jitter(1, 0.06);

    switch (kind) {
      case 'repair': {
        // Mechanical latch + warm major restoration chime
        const latch = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.02);
        const bpf = ctx.createBiquadFilter();
        bpf.type = 'bandpass';
        bpf.frequency.value = 1800 * p;
        const lg = ctx.createGain();
        lg.gain.setValueAtTime(0.08 * v, now);
        lg.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
        latch.connect(bpf);
        bpf.connect(lg);
        lg.connect(sfxGain);

        [440, 554.37, 659.25].forEach((freq, i) => {
          const t = now + 0.015 + i * 0.055;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq * p, t);
          g.gain.setValueAtTime(0.1 * v, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          osc.connect(g);
          g.connect(sfxGain);
          osc.start(t);
          osc.stop(t + 0.17);
        });
        break;
      }

      case 'shield_cell': {
        // Crystalline harmonic phase-cell chime
        [880, 1174.66, 1760].forEach((freq, i) => {
          const t = now + i * 0.042;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq * p, t);
          g.gain.setValueAtTime(0.095 * v, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
          osc.connect(g);
          g.connect(sfxGain);
          osc.start(t);
          osc.stop(t + 0.23);
        });
        break;
      }

      case 'overdrive_core': {
        // Rising energy sweep + bright octave ping
        const sweep = ctx.createOscillator();
        const sg = ctx.createGain();
        sweep.type = 'sawtooth';
        sweep.frequency.setValueAtTime(320 * p, now);
        sweep.frequency.exponentialRampToValueAtTime(1280 * p, now + 0.15);
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 2600;
        sg.gain.setValueAtTime(0.08 * v, now);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        sweep.connect(lpf);
        lpf.connect(sg);
        sg.connect(sfxGain);
        sweep.start(now);
        sweep.stop(now + 0.17);

        const ping = ctx.createOscillator();
        const pg = ctx.createGain();
        ping.type = 'sine';
        ping.frequency.setValueAtTime(1174.66 * p, now + 0.11);
        pg.gain.setValueAtTime(0.11 * v, now + 0.11);
        pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
        ping.connect(pg);
        pg.connect(sfxGain);
        ping.start(now + 0.11);
        ping.stop(now + 0.31);
        break;
      }

      case 'merit_box': {
        // Crisp military commendation metallic clink
        [1567.98, 2349.32].forEach((freq, i) => {
          const t = now + i * 0.048;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq * p, t);
          g.gain.setValueAtTime(0.095 * v, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
          osc.connect(g);
          g.connect(sfxGain);
          osc.start(t);
          osc.stop(t + 0.21);
        });
        break;
      }

      case 'rapid_ammo': {
        // Twin metallic magazine-lock clicks + upward charge blip
        for (let i = 0; i < 2; i++) {
          const t = now + i * 0.042;
          const clack = this.createNoiseSource(ctx, this.whiteNoiseBuffer, t, 0.018);
          const bpf = ctx.createBiquadFilter();
          bpf.type = 'bandpass';
          bpf.frequency.value = (2700 + i * 500) * p;
          bpf.Q.value = 2.4;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.095 * v, t);
          cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
          clack.connect(bpf);
          bpf.connect(cg);
          cg.connect(sfxGain);
        }

        const blip = ctx.createOscillator();
        const bg = ctx.createGain();
        blip.type = 'triangle';
        blip.frequency.setValueAtTime(520 * p, now + 0.05);
        blip.frequency.exponentialRampToValueAtTime(920 * p, now + 0.13);
        bg.gain.setValueAtTime(0.095 * v, now + 0.05);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
        blip.connect(bg);
        bg.connect(sfxGain);
        blip.start(now + 0.05);
        blip.stop(now + 0.16);
        break;
      }
    }
  }

  public playOverdriveActivate(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('overdrive_act', 0.2, now)) return;

    // Layer 1: Dramatic jet turbine spool-up
    const turbine = ctx.createOscillator();
    const tFilter = ctx.createBiquadFilter();
    const tGain = ctx.createGain();
    turbine.type = 'sawtooth';
    turbine.frequency.setValueAtTime(240, now);
    turbine.frequency.exponentialRampToValueAtTime(1520, now + 0.42);

    tFilter.type = 'bandpass';
    tFilter.frequency.setValueAtTime(500, now);
    tFilter.frequency.exponentialRampToValueAtTime(3200, now + 0.42);
    tFilter.Q.value = 1.8;

    tGain.gain.setValueAtTime(0.001, now);
    tGain.gain.linearRampToValueAtTime(0.14, now + 0.18);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);

    turbine.connect(tFilter);
    tFilter.connect(tGain);
    tGain.connect(this.sfxGain);
    turbine.start(now);
    turbine.stop(now + 0.58);

    // Layer 2: Afterburner ignition whoosh + sub punch
    const roar = this.createNoiseSource(ctx, this.pinkNoiseBuffer, now, 0.58);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(380, now);
    lpf.frequency.exponentialRampToValueAtTime(3400, now + 0.24);
    lpf.frequency.exponentialRampToValueAtTime(820, now + 0.56);

    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.001, now);
    rGain.gain.linearRampToValueAtTime(0.22, now + 0.12);
    rGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    roar.connect(lpf);
    lpf.connect(rGain);
    rGain.connect(this.sfxGain);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    subGain.gain.setValueAtTime(0.22, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.27);

    // Layer 3: Heroic D-minor/fifth harmonic swell
    const chordFilter = ctx.createBiquadFilter();
    chordFilter.type = 'lowpass';
    chordFilter.frequency.setValueAtTime(650, now + 0.08);
    chordFilter.frequency.exponentialRampToValueAtTime(4200, now + 0.34);
    chordFilter.frequency.exponentialRampToValueAtTime(1500, now + 0.78);

    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, now + 0.08);
    chordGain.gain.linearRampToValueAtTime(0.095, now + 0.24);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);

    chordFilter.connect(chordGain);
    chordGain.connect(this.sfxGain);

    [293.66, 440, 587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.08);
      osc.detune.setValueAtTime(idx % 2 === 0 ? -6 : 6, now + 0.08);
      osc.connect(chordFilter);
      osc.start(now + 0.08);
      osc.stop(now + 0.82);
    });
  }

  public playSynergyActivate(): void {
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    if (!ctx || !sfxGain) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('synergy_act', 0.2, now)) return;

    // Brief music swell without fighting active alerts
    this.swellMusic(0.5);
    if (this.sfxVolume <= 0) return;

    // Heroic 4-note military brass/chime arpeggio resolving into full chord
    const notes = [293.66, 440, 523.25, 587.33]; // D4 -> A4 -> C5 -> D5
    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.frequency.setValueAtTime(700, now);
    brassFilter.frequency.linearRampToValueAtTime(3400, now + 0.24);
    brassFilter.frequency.exponentialRampToValueAtTime(1400, now + 0.9);
    brassFilter.Q.value = 1.2;

    const brassBus = ctx.createGain();
    brassBus.gain.value = 1;
    brassFilter.connect(brassBus);
    brassBus.connect(sfxGain);

    notes.forEach((freq, i) => {
      const t = now + i * 0.068;
      const holdDur = i === 3 ? 0.62 : 0.38;

      for (const detune of [-6, 6]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.setValueAtTime(detune, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.048, t + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, t + holdDur);
        osc.connect(g);
        g.connect(brassFilter);
        osc.start(t);
        osc.stop(t + holdDur + 0.02);
      }

      // Bright high-octave chime ping
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, t);
      bg.gain.setValueAtTime(0.001, t);
      bg.gain.linearRampToValueAtTime(0.072, t + 0.006);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + holdDur + 0.14);
      bell.connect(bg);
      bg.connect(sfxGain);
      bell.start(t);
      bell.stop(t + holdDur + 0.16);
    });
  }

  public playBossAlert(): void {
    const ctx = this.ensurePlayableContext();
    const radioVhfFilter = this.radioVhfFilter;
    const sfxGain = this.sfxGain;
    const radioNoise = this.radioNoiseBuffer;
    if (!ctx || !radioVhfFilter || !sfxGain || !radioNoise) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('boss_alert', 0.4, now)) return;

    // Duck music smoothly by ~-9dB with 350ms release
    this.duckMusic(1.75, DUCK_DEPTH_DB);

    // Layer 1: Authentic dual-tone cockpit master caution / red-alert klaxon (Radio bus)
    if (this.radioVolume > 0) {
      const squelch = this.createNoiseSource(ctx, radioNoise, now, 0.032);
      const sqGain = ctx.createGain();
      sqGain.gain.setValueAtTime(0.13, now);
      sqGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      squelch.connect(sqGain);
      sqGain.connect(radioVhfFilter);

      for (let pulse = 0; pulse < 3; pulse++) {
        const t0 = now + 0.02 + pulse * 0.36;
        const tones = [
          { freq: 960, start: t0, dur: 0.135 },
          { freq: 720, start: t0 + 0.14, dur: 0.155 },
        ];
        for (const tone of tones) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(tone.freq, tone.start);
          g.gain.setValueAtTime(0.001, tone.start);
          g.gain.linearRampToValueAtTime(0.145, tone.start + 0.008);
          g.gain.setValueAtTime(0.135, tone.start + tone.dur - 0.015);
          g.gain.linearRampToValueAtTime(0.0001, tone.start + tone.dur);
          osc.connect(g);
          g.connect(radioVhfFilter);
          osc.start(tone.start);
          osc.stop(tone.start + tone.dur + 0.01);
        }
      }
    }

    // Layer 2: Deep ominous sub-horn (SFX bus)
    if (this.sfxVolume > 0) {
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.setValueAtTime(220, now);
      hornFilter.frequency.linearRampToValueAtTime(980, now + 0.24);
      hornFilter.frequency.exponentialRampToValueAtTime(260, now + 1.48);
      hornFilter.Q.value = 1.6;

      const hornGain = ctx.createGain();
      hornGain.gain.setValueAtTime(0.001, now);
      hornGain.gain.linearRampToValueAtTime(0.22, now + 0.16);
      hornGain.gain.setValueAtTime(0.19, now + 0.95);
      hornGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.52);

      hornFilter.connect(hornGain);
      hornGain.connect(sfxGain);

      for (const detune of [-7, 7]) {
        const saw = ctx.createOscillator();
        saw.type = 'sawtooth';
        saw.frequency.setValueAtTime(73.42, now); // D2
        saw.detune.setValueAtTime(detune, now);
        saw.connect(hornFilter);
        saw.start(now);
        saw.stop(now + 1.55);
      }

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(36.71, now); // D1
      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.24, now + 0.14);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.48);
      sub.connect(subGain);
      subGain.connect(sfxGain);
      sub.start(now);
      sub.stop(now + 1.5);
    }
  }

  public playRwrPing(): void {
    if (this.radioVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.radioVhfFilter) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('rwr', 0.45, now)) return;

    const p = jitter(1, 0.015);
    // Short urgent high-pitched RWR missile-warning double-beep
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.068;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2480 * p, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.115, t + 0.004);
      g.gain.setValueAtTime(0.105, t + 0.03);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.038);
      osc.connect(g);
      g.connect(this.radioVhfFilter);
      osc.start(t);
      osc.stop(t + 0.042);
    }
  }

  public playMedalUnlock(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    if (!ctx || !sfxGain) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('medal', 0.25, now)) return;

    // Triumphant D-major military brass/bell commendation fanfare
    const fanfare = [
      { freq: 293.66, delay: 0.0, dur: 0.16 }, // D4
      { freq: 369.99, delay: 0.1, dur: 0.16 }, // F#4
      { freq: 440.0, delay: 0.2, dur: 0.18 }, // A4
      { freq: 587.33, delay: 0.32, dur: 0.82 }, // D5
    ];

    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.frequency.setValueAtTime(800, now);
    brassFilter.frequency.linearRampToValueAtTime(3400, now + 0.35);
    brassFilter.frequency.exponentialRampToValueAtTime(1500, now + 1.15);
    brassFilter.Q.value = 1.1;
    brassFilter.connect(sfxGain);

    for (const note of fanfare) {
      const t = now + note.delay;
      for (const detune of [-6, 6]) {
        const brass = ctx.createOscillator();
        const bg = ctx.createGain();
        brass.type = 'sawtooth';
        brass.frequency.setValueAtTime(note.freq, t);
        brass.detune.setValueAtTime(detune, t);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(0.055, t + 0.016);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + note.dur);
        brass.connect(bg);
        bg.connect(brassFilter);
        brass.start(t);
        brass.stop(t + note.dur + 0.02);
      }

      // Commendation bell overtone shimmer
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(note.freq * 2, t);
      bellGain.gain.setValueAtTime(0.001, t);
      bellGain.gain.linearRampToValueAtTime(0.075, t + 0.006);
      bellGain.gain.exponentialRampToValueAtTime(0.0001, t + note.dur + 0.22);
      bell.connect(bellGain);
      bellGain.connect(sfxGain);
      bell.start(t);
      bell.stop(t + note.dur + 0.24);
    }

    // Final chord harmony bloom (F#4 + A4 + A5 shimmer)
    const bloomTime = now + 0.32;
    [369.99, 440.0, 880.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, bloomTime);
      g.gain.setValueAtTime(0.001, bloomTime);
      g.gain.linearRampToValueAtTime(idx === 2 ? 0.05 : 0.06, bloomTime + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, bloomTime + 0.92);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(bloomTime);
      osc.stop(bloomTime + 0.95);
    });
  }

  public playCancelShard(chainIndex: number): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('cancel_shard', 0.032, now)) return;

    const step = Number.isFinite(chainIndex)
      ? Math.abs(Math.floor(chainIndex)) % CANCEL_SHARD_SEMIS.length
      : 0;
    const baseFreq = midiToFreq(74 + CANCEL_SHARD_SEMIS[step]) * jitter(1, 0.012);
    const v = jitter(1, 0.05);

    // Primary crystalline ping
    const ping = ctx.createOscillator();
    const pGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(baseFreq, now);
    ping.frequency.exponentialRampToValueAtTime(baseFreq * 1.018, now + 0.022);
    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.linearRampToValueAtTime(0.088 * v, now + 0.004);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.115);
    ping.connect(pGain);
    pGain.connect(this.sfxGain);
    ping.start(now);
    ping.stop(now + 0.12);

    // Shimmering upper-octave crystal overtone
    const sparkle = ctx.createOscillator();
    const sGain = ctx.createGain();
    sparkle.type = 'triangle';
    sparkle.frequency.setValueAtTime(baseFreq * 2, now + 0.006);
    sGain.gain.setValueAtTime(0.0001, now + 0.006);
    sGain.gain.linearRampToValueAtTime(0.036 * v, now + 0.012);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    sparkle.connect(sGain);
    sGain.connect(this.sfxGain);
    sparkle.start(now + 0.006);
    sparkle.stop(now + 0.09);

    // Crisp micro-spark transient
    if (this.whiteNoiseBuffer) {
      const spark = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.014);
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 5400;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.024 * v, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      spark.connect(hpf);
      hpf.connect(nGain);
      nGain.connect(this.sfxGain);
    }
  }

  public playBossChainExplosion(step: number): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    const pinkNoise = this.pinkNoiseBuffer;
    const whiteNoise = this.whiteNoiseBuffer;
    if (!ctx || !sfxGain || !pinkNoise || !whiteNoise) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('boss_chain_exp', 0.06, now)) return;

    const s = Number.isFinite(step) ? Math.max(0, Math.floor(step)) : 0;
    const intensity = Math.min(1, s / 4);
    const isFinal = s >= 4;
    const p = jitter(1, 0.065);
    const v = jitter(1, 0.06);

    if (isFinal) {
      this.duckMusic(0.85, -7);
    }

    // Layer 1: Escalating sub-bass pressure punch (deepest on final cascade step)
    const subDur = isFinal ? 0.94 : 0.34 + intensity * 0.16;
    const subStartFreq = (isFinal ? 94 : Math.max(76, 118 - s * 8)) * p;
    const subEndFreq = isFinal ? 22 : Math.max(26, 36 - s * 2.5);
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(subStartFreq, now);
    subOsc.frequency.exponentialRampToValueAtTime(subEndFreq, now + subDur);
    subGain.gain.setValueAtTime((isFinal ? 0.38 : 0.21 + intensity * 0.09) * v, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + subDur);
    subOsc.connect(subGain);
    subGain.connect(sfxGain);
    subOsc.start(now);
    subOsc.stop(now + subDur + 0.02);

    // Layer 2: Heavy metallic hull-rupture shear resonance
    const shearDur = isFinal ? 0.62 : 0.32;
    const shearFilter = ctx.createBiquadFilter();
    shearFilter.type = 'bandpass';
    shearFilter.frequency.setValueAtTime((640 - intensity * 210) * p, now);
    shearFilter.frequency.exponentialRampToValueAtTime(isFinal ? 135 : 210, now + shearDur);
    shearFilter.Q.value = isFinal ? 3.8 : 3.1;

    const shearGain = ctx.createGain();
    shearGain.gain.setValueAtTime((isFinal ? 0.2 : 0.145 + intensity * 0.03) * v, now);
    shearGain.gain.exponentialRampToValueAtTime(0.0001, now + shearDur);
    shearFilter.connect(shearGain);
    shearGain.connect(sfxGain);

    for (const ratio of [1, 1.41]) {
      const metal = ctx.createOscillator();
      metal.type = ratio === 1 ? 'sawtooth' : 'square';
      metal.frequency.setValueAtTime((255 - intensity * 65) * ratio * p, now);
      metal.frequency.exponentialRampToValueAtTime((isFinal ? 42 : 64) * ratio * p, now + shearDur);
      metal.connect(shearFilter);
      metal.start(now);
      metal.stop(now + shearDur + 0.02);
    }

    // Layer 3: Filtered hull fireball roar
    const roarDur = isFinal ? 1.12 : 0.42 + intensity * 0.14;
    const roar = this.createNoiseSource(ctx, pinkNoise, now, roarDur);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime((isFinal ? 920 : 1140 - intensity * 180) * p, now);
    lpf.frequency.exponentialRampToValueAtTime(isFinal ? 72 : 115, now + roarDur);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime((isFinal ? 0.33 : 0.21 + intensity * 0.06) * v, now);
    rGain.gain.exponentialRampToValueAtTime(0.0001, now + roarDur);
    roar.connect(lpf);
    lpf.connect(rGain);
    rGain.connect(sfxGain);

    // Layer 4: High-energy structural shrapnel crack
    const crackDur = isFinal ? 0.48 : 0.18;
    const crack = this.createNoiseSource(ctx, whiteNoise, now, crackDur);
    const cBpf = ctx.createBiquadFilter();
    cBpf.type = 'bandpass';
    cBpf.frequency.value = (isFinal ? 1650 : 2150) * p;
    cBpf.Q.value = 1.3;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime((isFinal ? 0.17 : 0.105 + intensity * 0.03) * v, now);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + crackDur);
    crack.connect(cBpf);
    cBpf.connect(cGain);
    cGain.connect(sfxGain);
  }

  public playEmlRailgun(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    const whiteNoise = this.whiteNoiseBuffer;
    const pinkNoise = this.pinkNoiseBuffer;
    if (!ctx || !sfxGain || !whiteNoise || !pinkNoise) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('eml_railgun', 0.14, now)) return;

    const p = jitter(1, 0.035);
    const v = jitter(1, 0.05);
    this.duckMusic(0.28, -4.5);

    // Layer 1: Ultra-tight high-voltage capacitor discharge crack
    const capNoise = this.createNoiseSource(ctx, whiteNoise, now, 0.038);
    const capHpf = ctx.createBiquadFilter();
    capHpf.type = 'highpass';
    capHpf.frequency.value = 3400 * p;
    const capGain = ctx.createGain();
    capGain.gain.setValueAtTime(0.24 * v, now);
    capGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    capNoise.connect(capHpf);
    capHpf.connect(capGain);
    capGain.connect(sfxGain);

    const arcOsc = ctx.createOscillator();
    const arcGain = ctx.createGain();
    arcOsc.type = 'square';
    arcOsc.frequency.setValueAtTime(4600 * p, now);
    arcOsc.frequency.exponentialRampToValueAtTime(860 * p, now + 0.026);
    arcGain.gain.setValueAtTime(0.14 * v, now);
    arcGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
    arcOsc.connect(arcGain);
    arcGain.connect(sfxGain);
    arcOsc.start(now);
    arcOsc.stop(now + 0.032);

    // Layer 2: Supersonic electromagnetic whip (signature Ace Combat EML shriek)
    const whipFilter = ctx.createBiquadFilter();
    whipFilter.type = 'bandpass';
    whipFilter.frequency.setValueAtTime(3800 * p, now);
    whipFilter.frequency.exponentialRampToValueAtTime(310 * p, now + 0.27);
    whipFilter.Q.value = 3.2;

    const whipGain = ctx.createGain();
    whipGain.gain.setValueAtTime(0.001, now);
    whipGain.gain.linearRampToValueAtTime(0.22 * v, now + 0.007);
    whipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);
    whipFilter.connect(whipGain);
    whipGain.connect(sfxGain);

    for (const detune of [-9, 9]) {
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(2480 * p, now);
      saw.frequency.exponentialRampToValueAtTime(145 * p, now + 0.27);
      saw.detune.setValueAtTime(detune, now);
      saw.connect(whipFilter);
      saw.start(now);
      saw.stop(now + 0.3);
    }

    const railCarrier = ctx.createOscillator();
    const rcGain = ctx.createGain();
    railCarrier.type = 'sine';
    railCarrier.frequency.setValueAtTime(3250 * p, now + 0.004);
    railCarrier.frequency.exponentialRampToValueAtTime(460 * p, now + 0.19);
    rcGain.gain.setValueAtTime(0.11 * v, now + 0.004);
    rcGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    railCarrier.connect(rcGain);
    rcGain.connect(sfxGain);
    railCarrier.start(now + 0.004);
    railCarrier.stop(now + 0.21);

    // Layer 3: Deep low-end electromagnetic recoil punch
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(154 * p, now);
    punch.frequency.exponentialRampToValueAtTime(32, now + 0.34);
    punchGain.gain.setValueAtTime(0.32 * v, now);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    punch.connect(punchGain);
    punchGain.connect(sfxGain);
    punch.start(now);
    punch.stop(now + 0.36);

    // Layer 4: Supersonic magnetic shockwave wake
    const wake = this.createNoiseSource(ctx, pinkNoise, now + 0.01, 0.34);
    const wakeBpf = ctx.createBiquadFilter();
    wakeBpf.type = 'bandpass';
    wakeBpf.frequency.setValueAtTime(1480 * p, now + 0.01);
    wakeBpf.frequency.exponentialRampToValueAtTime(210, now + 0.35);
    wakeBpf.Q.value = 1.25;
    const wakeGain = ctx.createGain();
    wakeGain.gain.setValueAtTime(0.001, now + 0.01);
    wakeGain.gain.linearRampToValueAtTime(0.2 * v, now + 0.025);
    wakeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    wake.connect(wakeBpf);
    wakeBpf.connect(wakeGain);
    wakeGain.connect(sfxGain);
  }

  public playRankUp(rank: StyleRank): void {
    if (rank === 'D') return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    if (!ctx || !sfxGain) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('rank_up', 0.1, now)) return;

    if (rank === 'ACE') {
      this.swellMusic(0.45);
    }
    if (this.sfxVolume <= 0) return;

    // Tiny avionics HUD detent click
    if (this.whiteNoiseBuffer) {
      const click = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.014);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 3400;
      bpf.Q.value = 2.4;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.075, now);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      click.connect(bpf);
      bpf.connect(cg);
      cg.connect(sfxGain);
    }

    let midis: readonly number[];
    let stepGap = 0.048;
    let tailDur = 0.24;
    let level = 0.095;

    switch (rank) {
      case 'C':
        midis = [69, 74]; // A4, D5
        tailDur = 0.15;
        level = 0.07;
        break;
      case 'B':
        midis = [74, 77]; // D5, F5
        tailDur = 0.17;
        level = 0.078;
        break;
      case 'A':
        midis = [69, 74, 78]; // A4, D5, F#5 triad
        tailDur = 0.22;
        level = 0.092;
        break;
      case 'S':
        midis = [74, 78, 81]; // D5, F#5, A5 bright triad
        tailDur = 0.26;
        level = 0.102;
        break;
      case 'SS':
        midis = [76, 81, 85]; // E5, A5, C#6 luminous triad
        stepGap = 0.046;
        tailDur = 0.3;
        level = 0.108;
        break;
      case 'ACE':
        midis = [74, 81, 86, 93]; // D5, A5, D6 + soaring extra heroic fifth A6
        stepGap = 0.044;
        tailDur = 0.48;
        level = 0.118;
        break;
    }

    midis.forEach((midi, idx) => {
      const t = now + 0.008 + idx * stepGap;
      const isLast = idx === midis.length - 1;
      const dur = isLast ? tailDur : 0.16;
      const freq = midiToFreq(midi);

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isLast ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(isLast ? level * 1.12 : level, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(t);
      osc.stop(t + dur + 0.015);

      if (rank === 'SS' || rank === 'ACE') {
        const over = ctx.createOscillator();
        const og = ctx.createGain();
        over.type = 'sine';
        over.frequency.setValueAtTime(freq * 1.5, t + 0.004);
        og.gain.setValueAtTime(0.0001, t + 0.004);
        og.gain.linearRampToValueAtTime(level * 0.28, t + 0.01);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
        over.connect(og);
        og.connect(sfxGain);
        over.start(t + 0.004);
        over.stop(t + dur + 0.015);
      }
    });

    // Extra heroic fifth warm brass shimmer on ACE rank
    if (rank === 'ACE') {
      const bloomStart = now + 0.008 + (midis.length - 1) * stepGap;
      const brassFilter = ctx.createBiquadFilter();
      brassFilter.type = 'lowpass';
      brassFilter.frequency.setValueAtTime(950, bloomStart);
      brassFilter.frequency.linearRampToValueAtTime(3600, bloomStart + 0.14);
      brassFilter.frequency.exponentialRampToValueAtTime(1400, bloomStart + 0.56);
      brassFilter.connect(sfxGain);

      [293.66, 440.0].forEach((freq) => {
        const saw = ctx.createOscillator();
        const bg = ctx.createGain();
        saw.type = 'sawtooth';
        saw.frequency.setValueAtTime(freq, bloomStart);
        bg.gain.setValueAtTime(0.0001, bloomStart);
        bg.gain.linearRampToValueAtTime(0.052, bloomStart + 0.025);
        bg.gain.exponentialRampToValueAtTime(0.0001, bloomStart + 0.56);
        saw.connect(bg);
        bg.connect(brassFilter);
        saw.start(bloomStart);
        saw.stop(bloomStart + 0.58);
      });
    }
  }

  public playCorridorSelect(): void {
    if (this.radioVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const radioGain = this.radioGain;
    if (!ctx || !radioGain || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('corridor_select', 0.055, now)) return;

    const p = jitter(1, 0.03);

    // Crisp radar-lock vector switch click
    const click = this.createNoiseSource(ctx, this.whiteNoiseBuffer, now, 0.015);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 3400 * p;
    bpf.Q.value = 2.5;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.095, now);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
    click.connect(bpf);
    bpf.connect(cGain);
    cGain.connect(radioGain);

    const detent = ctx.createOscillator();
    const dGain = ctx.createGain();
    detent.type = 'triangle';
    detent.frequency.setValueAtTime(1580 * p, now);
    detent.frequency.exponentialRampToValueAtTime(620 * p, now + 0.014);
    dGain.gain.setValueAtTime(0.062, now);
    dGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
    detent.connect(dGain);
    dGain.connect(radioGain);
    detent.start(now);
    detent.stop(now + 0.019);

    // Subtle two-step radar vector lock confirmation tone
    const steps = [
      { freq: 880, offset: 0.016, dur: 0.048, gain: 0.072 },
      { freq: 1318.51, offset: 0.062, dur: 0.115, gain: 0.088 },
    ];
    for (const st of steps) {
      const t = now + st.offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(st.freq * p, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(st.gain, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + st.dur);
      osc.connect(g);
      g.connect(radioGain);
      osc.start(t);
      osc.stop(t + st.dur + 0.01);
    }
  }

  public playShopBuy(): void {
    if (this.sfxVolume <= 0) return;
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    const whiteNoise = this.whiteNoiseBuffer;
    const pinkNoise = this.pinkNoiseBuffer;
    if (!ctx || !sfxGain || !whiteNoise || !pinkNoise) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('shop_buy', 0.06, now)) return;

    const p = jitter(1, 0.04);

    // Layer 1: Satisfying metallic ordnance-latch double click
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.042;
      const clack = this.createNoiseSource(ctx, whiteNoise, t, 0.02);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = (2100 + i * 950) * p;
      bpf.Q.value = 2.6;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(i === 0 ? 0.11 : 0.135, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      clack.connect(bpf);
      bpf.connect(nGain);
      nGain.connect(sfxGain);

      const bolt = ctx.createOscillator();
      const bGain = ctx.createGain();
      bolt.type = 'triangle';
      bolt.frequency.setValueAtTime((480 + i * 190) * p, t);
      bolt.frequency.exponentialRampToValueAtTime((165 + i * 45) * p, t + 0.032);
      bGain.gain.setValueAtTime(i === 0 ? 0.095 : 0.115, t);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
      bolt.connect(bGain);
      bGain.connect(sfxGain);
      bolt.start(t);
      bolt.stop(t + 0.04);
    }

    // Layer 2: Brief hydraulic ordnance-rack load hiss
    const hydro = this.createNoiseSource(ctx, pinkNoise, now + 0.028, 0.095);
    const hBpf = ctx.createBiquadFilter();
    hBpf.type = 'bandpass';
    hBpf.frequency.setValueAtTime(1150 * p, now + 0.028);
    hBpf.frequency.exponentialRampToValueAtTime(2550 * p, now + 0.12);
    hBpf.Q.value = 1.6;
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.0001, now + 0.028);
    hGain.gain.linearRampToValueAtTime(0.068, now + 0.05);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.123);
    hydro.connect(hBpf);
    hBpf.connect(hGain);
    hGain.connect(sfxGain);

    // Layer 3: Armed hydraulic confirmation chime
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const t = now + 0.055 + idx * 0.046;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * p, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(idx === 2 ? 0.095 : 0.082, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (idx === 2 ? 0.21 : 0.14));
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public playApexAwaken(): void {
    const ctx = this.ensurePlayableContext();
    const sfxGain = this.sfxGain;
    if (!ctx || !sfxGain) return;

    const now = ctx.currentTime;
    if (this.isRateLimited('apex_awaken', 0.2, now)) return;

    this.swellMusic(0.65);
    if (this.sfxVolume <= 0) return;

    // Layer 1: Resonant sub-bass power ignition
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(104, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.38);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.18, now + 0.04);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    sub.connect(subGain);
    subGain.connect(sfxGain);
    sub.start(now);
    sub.stop(now + 0.44);

    // Layer 2: Twin-chord resonant power-up swell (Dm9 -> radiant D major/fifth apex bloom)
    const chords: Array<{ start: number; dur: number; freqs: readonly number[]; peakCut: number; gain: number }> = [
      {
        start: now,
        dur: 0.34,
        freqs: [293.66, 349.23, 440, 659.25], // D4, F4, A4, E5
        peakCut: 2450,
        gain: 0.044,
      },
      {
        start: now + 0.22,
        dur: 0.88,
        freqs: [293.66, 440, 739.99, 880, 1174.66], // D4, A4, F#5, A5, D6
        peakCut: 4800,
        gain: 0.052,
      },
    ];

    for (const chord of chords) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, chord.start);
      filter.frequency.linearRampToValueAtTime(chord.peakCut, chord.start + chord.dur * 0.36);
      filter.frequency.exponentialRampToValueAtTime(1500, chord.start + chord.dur);
      filter.Q.value = 1.45;
      filter.connect(sfxGain);

      chord.freqs.forEach((freq, idx) => {
        for (const detune of [-6, 6]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(freq, chord.start);
          osc.detune.setValueAtTime(detune, chord.start);
          g.gain.setValueAtTime(0.0001, chord.start);
          g.gain.linearRampToValueAtTime(chord.gain, chord.start + 0.065);
          g.gain.exponentialRampToValueAtTime(0.0001, chord.start + chord.dur);
          osc.connect(g);
          g.connect(filter);
          osc.start(chord.start);
          osc.stop(chord.start + chord.dur + 0.02);
        }
      });
    }

    // Layer 3: Ascending crystalline Apex Lv.3 glissando shimmer
    [880, 1174.66, 1479.98, 1760].forEach((freq, idx) => {
      const t = now + 0.16 + idx * 0.048;
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, t);
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(0.072, t + 0.008);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + (idx === 3 ? 0.62 : 0.32));
      bell.connect(bg);
      bg.connect(sfxGain);
      bell.start(t);
      bell.stop(t + 0.65);
    });
  }
}

export const audio = new TacticalAudio();
