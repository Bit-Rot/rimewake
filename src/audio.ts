type Cue = 'cast' | 'snow' | 'hit' | 'ward' | 'wave' | 'redraw' | 'win' | 'lose';

const cues: Record<Cue, { notes: number[]; seconds: number; wave: OscillatorType; gain: number }> = {
  cast: { notes: [196, 587, 880], seconds: 0.24, wave: 'sine', gain: 0.09 },
  snow: { notes: [988, 1480, 1760], seconds: 0.31, wave: 'sine', gain: 0.058 },
  hit: { notes: [82, 57], seconds: 0.19, wave: 'triangle', gain: 0.13 },
  ward: { notes: [392, 494, 784], seconds: 0.38, wave: 'sine', gain: 0.075 },
  wave: { notes: [130, 202, 261], seconds: 0.95, wave: 'sine', gain: 0.115 },
  redraw: { notes: [440, 659, 784], seconds: 0.34, wave: 'triangle', gain: 0.054 },
  win: { notes: [261, 392, 523, 659], seconds: 1.15, wave: 'sine', gain: 0.102 },
  lose: { notes: [294, 220, 147], seconds: 1.38, wave: 'triangle', gain: 0.075 },
};

export class GameAudio {
  private context: AudioContext | null = null;
  private bus: GainNode | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context && this.bus) this.bus.gain.setTargetAtTime(muted ? 0 : 0.8, this.context.currentTime, 0.025);
  }

  unlock = (): void => {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
      return;
    }
    try {
      this.context = new AudioContext();
      this.bus = this.context.createGain();
      this.bus.gain.value = this.muted ? 0 : 0.8;
      this.bus.connect(this.context.destination);
      this.startWind();
      void this.context.resume().catch(() => {});
    } catch {
      this.context = null;
    }
  };

  private startWind(): void {
    const context = this.context!;
    const buffer = context.createBuffer(1, 4 * context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = 0.97 * last + (Math.random() * 2 - 1) * 0.03;
      data[i] = last * Math.min(1, i / 5000, (data.length - i) / 5000);
    }
    const wind = context.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const gain = context.createGain();
    gain.gain.value = 0.12;
    wind.connect(gain).connect(this.bus!);
    wind.start();
  }

  play(cue: Cue): void {
    const context = this.context;
    if (!context || !this.bus || this.muted) return;
    const { notes, seconds, wave, gain } = cues[cue];
    for (const [index, note] of notes.entries()) {
      const start = context.currentTime + index * Math.min(0.14, seconds / 5);
      const end = start + seconds;
      const osc = context.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(note, start);
      if (cue === 'hit') osc.frequency.exponentialRampToValueAtTime(note * 0.54, end);
      const volume = context.createGain();
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(gain / Math.sqrt(index + 1), start + 0.021);
      volume.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(volume).connect(this.bus);
      osc.start(start);
      osc.stop(end + 0.01);
    }
  }
}
