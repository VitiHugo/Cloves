export interface SoundNote { midi: number }
export interface SoundEvent { note: SoundNote; beats: number }
export interface ScheduledSound { oscillator: OscillatorNode; envelope: GainNode }

import { frequency } from './music.ts';

function instrumentWave(context: BaseAudioContext) {
  return context.createPeriodicWave(
    new Float32Array(7),
    new Float32Array([0, 1, 0.38, 0.18, 0.11, 0.05, 0.025]),
  );
}

function scheduleTone(context: BaseAudioContext, output: AudioNode, wave: PeriodicWave, note: SoundNote, at: number, duration: number, peak: number, hold = false): ScheduledSound {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.setPeriodicWave(wave);
  oscillator.frequency.setValueAtTime(frequency(note.midi), at);
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(peak, at + 0.018);
  const decay = Math.min(0.24, duration / 2);
  envelope.gain.exponentialRampToValueAtTime(peak * 0.28, at + decay);
  if (hold) envelope.gain.exponentialRampToValueAtTime(peak * 0.18, at + Math.max(decay, duration - 0.09));
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(envelope);
  envelope.connect(output);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.01);
  return { oscillator, envelope };
}

export function scheduleNotes(context: BaseAudioContext, output: AudioNode, notes: SoundNote[], start: number, spacing = 0, duration = 1.18) {
  const wave = instrumentWave(context);
  return notes.map((note, index) => {
    const at = start + index * spacing;
    const peak = (spacing ? 0.23 : 0.3 / Math.sqrt(notes.length)) * (index ? 0.85 : 1);
    return scheduleTone(context, output, wave, note, at, duration, peak);
  });
}

export function schedulePhrase(context: BaseAudioContext, output: AudioNode, events: SoundEvent[], start: number, bpm: number) {
  const wave = instrumentWave(context);
  const beat = 60 / bpm;
  let elapsed = 0;
  const nodes = events.map(({ note, beats }) => {
    const at = start + elapsed;
    const span = beats * beat;
    elapsed += span;
    return scheduleTone(context, output, wave, note, at, span * 0.88, 0.25, true);
  });
  return { nodes, elapsed };
}

export function scheduleClick(context: AudioContext, at: number, accent: boolean): ScheduledSound {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.frequency.value = accent ? 1120 : 770;
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(accent ? 0.21 : 0.13, at + 0.004);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
  oscillator.connect(envelope);
  envelope.connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + 0.085);
  return { oscillator, envelope };
}

export class Player {
  context?: AudioContext;
  current: ScheduledSound[] = [];
  revision = 0;
  timer?: ReturnType<typeof setInterval>;
  private strikeWave?: PeriodicWave;

  stop() {
    this.revision++;
    clearInterval(this.timer);
    for (const { oscillator, envelope } of this.current) {
      envelope.disconnect();
      try { oscillator.stop(); } catch { /* The oscillator already finished. */ }
    }
    this.current = [];
  }

  async runningContext() {
    this.stop();
    const revision = this.revision;
    const Audio = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) throw new Error('Este navegador não oferece suporte à reprodução de áudio.');
    this.context ??= new Audio();
    const context = this.context;
    if (context.state !== 'running') await context.resume();
    if (revision !== this.revision) return null;
    if (context.state !== 'running') throw new Error('O navegador bloqueou o áudio.');
    return context;
  }

  async play(notes: SoundNote[], style = 'chord') {
    const context = await this.runningContext();
    if (!context) return 0;
    const spacing = style === 'chord' ? 0 : style === 'scale' ? 0.23 : 0.42;
    const duration = style === 'chord' ? 1.2 : style === 'scale' ? 0.53 : 0.8;
    this.current = scheduleNotes(context, context.destination, notes, context.currentTime + 0.04, spacing, duration);
    return (0.05 + duration + spacing * (notes.length - 1)) * 1000;
  }

  async playPhrase(events: SoundEvent[], bpm: number) {
    const context = await this.runningContext();
    if (!context) return 0;
    const { nodes, elapsed } = schedulePhrase(context, context.destination, events, context.currentTime + 0.04, bpm);
    this.current = nodes;
    return (0.05 + elapsed) * 1000;
  }

  async playChords(chords: readonly SoundNote[][]) {
    const context = await this.runningContext();
    if (!context) return 0;
    const wave = instrumentWave(context);
    const start = context.currentTime + .04;
    const spacing = .72;
    this.current = chords.flatMap((notes, index) => notes.map(note => scheduleTone(
      context, context.destination, wave, note, start + index * spacing,
      index === chords.length - 1 ? 1.1 : .64, .28 / Math.sqrt(notes.length), true,
    )));
    return (spacing * (chords.length - 1) + 1.15) * 1000;
  }

  strike(midi: number) {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    this.strikeWave ??= instrumentWave(context);
    const sound = scheduleTone(context, context.destination, this.strikeWave, { midi }, context.currentTime + .012, .56, .10);
    this.current.push(sound);
    sound.oscillator.onended = () => {
      sound.envelope.disconnect();
      this.current = this.current.filter(node => node !== sound);
    };
  }

  async roundClock(bpm: number, from: number, throughBeat: number) {
    const context = await this.runningContext();
    if (!context) return null;
    const period = 60 / bpm;
    const downbeat = context.currentTime + 0.09 - from;
    for (let beat = Math.ceil(from / period - 1e-7); beat <= throughBeat; beat++) {
      this.current.push(scheduleClick(context, downbeat + beat * period, beat % 4 === 0));
    }
    return {
      elapsedAt: (timestamp = performance.now()) => {
        const output = context.getOutputTimestamp?.();
        const audioTime = output?.contextTime && output.performanceTime
          ? output.contextTime + (timestamp - output.performanceTime) / 1000
          : context.currentTime - (context.outputLatency || 0) + (timestamp - performance.now()) / 1000;
        return audioTime - downbeat;
      },
    };
  }

  async metronome(bpm: number) {
    const context = await this.runningContext();
    if (!context) return 0;
    const duration = 60 / bpm;
    let next = context.currentTime + 0.045;
    let beat = 0;
    const tick = () => {
      const now = context.currentTime;
      if (next < now) {
        const skipped = Math.ceil((now - next) / duration);
        next += skipped * duration;
        beat += skipped;
      }
      while (next < now + 0.12) {
        const node = scheduleClick(context, next, beat % 4 === 0);
        this.current.push(node);
        node.oscillator.onended = () => {
          node.envelope.disconnect();
          this.current = this.current.filter(item => item !== node);
        };
        next += duration;
        beat++;
      }
    };
    tick();
    this.timer = setInterval(tick, 25);
    return Infinity;
  }
}

const feedbackPlayer = new Player();

export async function playCorrectBell() {
  try {
    const context = await feedbackPlayer.runningContext();
    if (!context) return;

    const wave = context.createPeriodicWave(
      new Float32Array(6),
      new Float32Array([0, 1, .36, .14, .28, .08]),
    );
    const start = context.currentTime + .01;
    feedbackPlayer.current = [
      scheduleTone(context, context.destination, wave, { midi: 76 }, start, .19, .10),
      scheduleTone(context, context.destination, wave, { midi: 81 }, start + .075, .31, .09),
    ];
  } catch {
    // Answer feedback remains visible when the browser cannot play the cue.
  }
}
