import type { AudioConfig, BiomeType, Vec3, WeatherType } from "./types";

interface SpatialVoice {
  panner: PannerNode;
  gain: GainNode;
  osc1?: OscillatorNode;
  osc2?: OscillatorNode;
  filter?: BiquadFilterNode;
  lfo?: OscillatorNode;
  profile: string;
}

/**
 * Real-time 3D Spatial Audio Engine built on Web Audio API.
 * Synthesizes procedural ambient soundscapes, spatial vehicle engines,
 * drone/aircraft rotors, footsteps, explosions, and collision impacts,
 * and exposes a MediaStreamDestination so exported videos capture live audio.
 */
export class UfuqAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private musicOscs: OscillatorNode[] = [];
  private voices = new Map<string, SpatialVoice>();
  private config: AudioConfig = {
    masterVolume: 0.75,
    ambientVolume: 0.45,
    sfxVolume: 0.85,
    musicVolume: 0.3,
    musicEnabled: false,
    muted: false,
  };
  private unlocked = false;

  unlock(): boolean {
    if (typeof window === "undefined") return false;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.ambientGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.streamDest = this.ctx.createMediaStreamDestination();

        this.ambientGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.masterGain.connect(this.streamDest);

        this.noiseBuffer = this.createNoiseBuffer(3);
        this.startAmbientBed();
        this.startMusicBed();
        this.applyConfig(this.config);
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  isUnlocked(): boolean {
    return this.unlocked && this.ctx?.state === "running";
  }

  getMediaStream(): MediaStream | null {
    return this.streamDest?.stream ?? null;
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft brown/pink-ish noise
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    return buffer;
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.noiseBuffer || !this.ambientGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 320;
    filter.Q.value = 0.8;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    src.connect(filter);
    filter.connect(this.ambientGain);
    src.start();
    this.ambientSource = src;
    this.ambientFilter = filter;
  }

  private startMusicBed(): void {
    if (!this.ctx || !this.musicGain) return;
    // Subtle cinematic D-minor harmonic drone
    const freqs = [73.42, 110.0, 146.83, 220.0];
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.connect(this.musicGain);

    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? "sawtooth" : "triangle";
      osc.frequency.value = freqs[i];
      osc.detune.value = (i - 1.5) * 6;
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.12 : 0.05;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      this.musicOscs.push(osc);
    }
  }

  updateAtmosphere(biome: BiomeType, weather: WeatherType): void {
    if (!this.ambientFilter || !this.ctx) return;
    const now = this.ctx.currentTime;
    let freq = 320;
    let q = 0.8;
    if (weather === "rain") {
      freq = 1400;
      q = 0.45;
    } else if (weather === "dust_storm") {
      freq = 480;
      q = 1.1;
    } else if (biome === "coastal") {
      freq = 260;
      q = 0.6;
    } else if (biome === "alpine") {
      freq = 620;
      q = 1.4;
    }
    this.ambientFilter.frequency.setTargetAtTime(freq, now, 0.4);
    this.ambientFilter.Q.setTargetAtTime(q, now, 0.4);
  }

  applyConfig(cfg: AudioConfig): void {
    this.config = { ...cfg };
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain || !this.musicGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(
      cfg.muted ? 0 : cfg.masterVolume,
      now,
      0.08
    );
    this.ambientGain.gain.setTargetAtTime(cfg.ambientVolume * 0.35, now, 0.1);
    this.sfxGain.gain.setTargetAtTime(cfg.sfxVolume, now, 0.08);
    this.musicGain.gain.setTargetAtTime(
      cfg.musicEnabled ? cfg.musicVolume * 0.45 : 0,
      now,
      0.25
    );
  }

  updateListener(pos: Vec3, forward: Vec3, up: Vec3): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const now = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos[0], now, 0.05);
      l.positionY.setTargetAtTime(pos[1], now, 0.05);
      l.positionZ.setTargetAtTime(pos[2], now, 0.05);
      l.forwardX.setTargetAtTime(forward[0], now, 0.05);
      l.forwardY.setTargetAtTime(forward[1], now, 0.05);
      l.forwardZ.setTargetAtTime(forward[2], now, 0.05);
      l.upX.setTargetAtTime(up[0], now, 0.05);
      l.upY.setTargetAtTime(up[1], now, 0.05);
      l.upZ.setTargetAtTime(up[2], now, 0.05);
    } else {
      l.setPosition(pos[0], pos[1], pos[2]);
      l.setOrientation(forward[0], forward[1], forward[2], up[0], up[1], up[2]);
    }
  }

  syncEntityVoice(
    id: string,
    profile: string,
    pos: Vec3,
    volume: number,
    pitch: number,
    active: boolean
  ): void {
    if (!this.ctx || !this.sfxGain || profile === "none" || profile === "footsteps") {
      this.removeEntityVoice(id);
      return;
    }
    let v = this.voices.get(id);
    if (!v || v.profile !== profile) {
      this.removeEntityVoice(id);
      const panner = this.ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = 3;
      panner.maxDistance = 60;
      panner.rolloffFactor = 1.2;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();

      if (profile === "engine") {
        osc1.type = "sawtooth";
        osc2.type = "triangle";
        osc1.frequency.value = 48;
        osc2.frequency.value = 96;
        filter.frequency.value = 210;
      } else if (profile === "rotor" || profile === "propeller") {
        osc1.type = "sawtooth";
        osc2.type = "square";
        osc1.frequency.value = profile === "rotor" ? 135 : 82;
        osc2.frequency.value = profile === "rotor" ? 270 : 123;
        filter.frequency.value = 520;
      } else {
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.value = 110;
        osc2.frequency.value = 165;
        filter.frequency.value = 340;
      }

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.sfxGain);
      osc1.start();
      osc2.start();

      v = { panner, gain, osc1, osc2, filter, profile };
      this.voices.set(id, v);
    }

    const now = this.ctx.currentTime;
    if (v.panner.positionX) {
      v.panner.positionX.setTargetAtTime(pos[0], now, 0.06);
      v.panner.positionY.setTargetAtTime(pos[1], now, 0.06);
      v.panner.positionZ.setTargetAtTime(pos[2], now, 0.06);
    } else {
      v.panner.setPosition(pos[0], pos[1], pos[2]);
    }

    const targetGain = active ? volume * 0.08 : 0;
    v.gain.gain.setTargetAtTime(targetGain, now, 0.12);
    if (v.osc1 && v.osc2) {
      const base =
        profile === "engine"
          ? 48
          : profile === "rotor"
            ? 135
            : profile === "propeller"
              ? 82
              : 110;
      v.osc1.frequency.setTargetAtTime(base * pitch, now, 0.1);
      v.osc2.frequency.setTargetAtTime(base * 2 * pitch, now, 0.1);
    }
  }

  removeEntityVoice(id: string): void {
    const v = this.voices.get(id);
    if (!v) return;
    try {
      v.osc1?.stop();
      v.osc2?.stop();
      v.lfo?.stop();
      v.gain.disconnect();
      v.panner.disconnect();
    } catch {
      // ignore already stopped
    }
    this.voices.delete(id);
  }

  playExplosion(pos: Vec3, intensity = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const panner = this.createOneShotPanner(pos);

    // Sub-bass cinematic boom
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.85);
    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.75 * intensity, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    osc.connect(oscGain);
    oscGain.connect(panner);
    osc.start(now);
    osc.stop(now + 1.25);

    // Roaring debris noise burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 1.8);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.65 * intensity, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(panner);
    noise.start(now);
    noise.stop(now + 2.2);
  }

  playImpact(pos: Vec3, velocity = 5): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const clamped = Math.min(1, Math.max(0.08, velocity / 14));
    const now = this.ctx.currentTime;
    const panner = this.createOneShotPanner(pos);

    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(140 + clamped * 90, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * clamped, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playFootstep(pos: Vec3, volume = 0.5): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const panner = this.createOneShotPanner(pos);
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 380 + Math.random() * 140;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18 * volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    noise.connect(filter);
    filter.connect(g);
    g.connect(panner);
    noise.start(now);
    noise.stop(now + 0.13);
  }

  playWhoosh(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.42);
    filter.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.48);
  }

  private createOneShotPanner(pos: Vec3): PannerNode {
    const panner = this.ctx!.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = 4;
    panner.maxDistance = 80;
    panner.rolloffFactor = 1.0;
    panner.setPosition(pos[0], pos[1], pos[2]);
    panner.connect(this.sfxGain!);
    return panner;
  }

  dispose(): void {
    for (const id of [...this.voices.keys()]) this.removeEntityVoice(id);
    try {
      this.ambientSource?.stop();
      for (const o of this.musicOscs) o.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
