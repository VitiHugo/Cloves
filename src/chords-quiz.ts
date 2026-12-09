import { accidentalSigns, noteName, parseTone, shuffled, toneAt } from './music.ts';
import type { Pitch } from './music.ts';

export type Repertoire = 'triads' | 'sevenths' | 'inversions';

interface Voicing {
  notes: Pitch[];
  bass?: Pitch;
}

export interface ChordExercise {
  symbol: string;
  target: Voicing;
  choices: Voicing[];
}

export interface ChordGrade {
  correct: boolean;
  missing: string[];
  extra: string[];
  bass?: { expected: string; played: string | null };
}

export interface ChordResponse {
  grade: ChordGrade;
  /** Seconds from the beat on which the chord should be played. */
  offset: number | null;
}

const pitchNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const beatsPerChord = 4;
export const roundSize = 6;

type Quality = 'major' | 'minor' | 'major7' | 'minor7' | 'dominant7';
const qualities: Record<Quality, { symbol: string; third: number; seventh?: number }> = {
  major: { symbol: '', third: 4 },
  minor: { symbol: 'm', third: 3 },
  major7: { symbol: 'maj7', third: 4, seventh: 11 },
  minor7: { symbol: 'm7', third: 3, seventh: 10 },
  dominant7: { symbol: '7', third: 4, seventh: 10 },
};

type Recipe = readonly [root: string, quality: Quality, bassIndex?: number];
const majorRoots = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const minorRoots = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const triadQualities = ['major', 'minor'] as const;
const seventhQualities = ['major7', 'minor7', 'dominant7'] as const;

function expandRecipes(opening: Recipe[], kinds: readonly Quality[], inverted = false) {
  const pool = [...opening];
  for (const quality of kinds) {
    const roots = quality === 'minor' || quality === 'minor7' ? minorRoots : majorRoots;
    const bassIndexes = inverted ? (qualities[quality].seventh === undefined ? [1, 2] : [1, 2, 3]) : [undefined];
    for (const root of roots) {
      for (const bassIndex of bassIndexes) {
        if (!opening.some(([otherRoot, otherQuality, otherBass]) =>
          otherRoot === root && otherQuality === quality && otherBass === bassIndex)) {
          pool.push([root, quality, bassIndex]);
        }
      }
    }
  }
  return pool;
}

const recipes: Record<Repertoire, Recipe[]> = {
  triads: expandRecipes(
    [['D', 'minor'], ['F', 'major'], ['C', 'major'], ['G', 'major'], ['A', 'minor'], ['E', 'major']],
    triadQualities,
  ),
  sevenths: expandRecipes(
    [['D', 'minor7'], ['G', 'dominant7'], ['C', 'major7'], ['A', 'minor7'], ['F', 'major7'], ['E', 'dominant7']],
    seventhQualities,
  ),
  inversions: expandRecipes(
    [['D', 'minor7', 1], ['C', 'major', 1], ['G', 'major', 2], ['F', 'major', 1], ['A', 'minor', 2], ['G', 'dominant7', 3]],
    [...triadQualities, ...seventhQualities], true,
  ),
};

function midiClass(midi: number) {
  return midi % 12;
}

function cipher(symbol: string) {
  return symbol.replace('#', '♯').replace('b', '♭');
}

function item([rootName, quality, bassIndex]: Recipe, random: () => number): ChordExercise {
  const root = parseTone(rootName);
  const { symbol, third, seventh } = qualities[quality];
  const tones = [root, toneAt(root, 2, third), toneAt(root, 4, 7)];
  if (seventh !== undefined) tones.push(toneAt(root, 6, seventh));
  const bass = bassIndex === undefined ? undefined : tones[bassIndex];
  const target = { notes: tones, bass };
  const wrongThird = tones.map((tone, i) => i === 1 ? toneAt(root, 2, third === 3 ? 4 : 3) : tone);
  const wrongFifth = tones.map((tone, i) => i === 2 ? toneAt(root, 4, 6) : tone);
  const wrongLast = seventh === undefined
    ? [root, tones[1], toneAt(root, 4, 8)]
    : [...tones.slice(0, 3), toneAt(root, 6, seventh === 10 ? 11 : 10)];
  const choices: Voicing[] = bass
    ? [target, { notes: tones, bass: root }, { notes: tones, bass: tones.find((_, i) => i !== 0 && i !== bassIndex) },
        { notes: wrongThird, bass: wrongThird[bassIndex!] }]
    : [target, { notes: wrongThird }, { notes: wrongFifth }, { notes: wrongLast }];
  return {
    symbol: cipher(rootName) + symbol + (bass ? '/' + bass.letter + accidentalSigns[bass.accidental] : ''),
    target, choices: shuffled(choices, random),
  };
}

export function chordRound(repertoire: Repertoire, first = false, random = Math.random) {
  const pool = recipes[repertoire];
  return (first ? pool : shuffled(pool, random)).slice(0, roundSize).map(recipe => item(recipe, random));
}

export function playChoice(choice: Voicing) {
  if (!choice.bass) return choice.notes.map(note => note.midi);
  const bass = choice.bass.midi;
  return choice.notes.map(note => note.midi < bass ? note.midi + 12 : note.midi);
}

export function gradeChord(chord: ChordExercise, midi: readonly number[], requireRoot = false): ChordGrade {
  const classes = new Set(midi.map(midiClass));
  const expected = new Set(chord.target.notes.map(note => midiClass(note.midi)));
  const missing = chord.target.notes.filter(note => !classes.has(midiClass(note.midi))).map(noteName);
  const extra = [...classes].filter(value => !expected.has(value)).map(value => noteName(parseTone(pitchNames[value])));
  const expectedBass = chord.target.bass ?? (requireRoot ? chord.target.notes[0] : undefined);
  const playedBass = midi.length ? midiClass(Math.min(...midi)) : null;
  const bass = expectedBass && playedBass !== midiClass(expectedBass.midi)
    ? { expected: noteName(expectedBass), played: playedBass === null ? null
      : noteName(chord.target.notes.find(note => midiClass(note.midi) === playedBass) ?? parseTone(pitchNames[playedBass])) }
    : undefined;
  return { correct: !missing.length && !extra.length && !bass, missing, extra, bass };
}

export function timingWindows(secondsPerBeat: number) {
  return { onBeat: Math.min(.5, secondsPerBeat * .48), capture: Math.min(1.25, secondsPerBeat * 1.15) };
}

export function timingLabel(offset: number, secondsPerBeat: number) {
  return Math.abs(offset) <= timingWindows(secondsPerBeat).onBeat
    ? 'No tempo' : offset < 0 ? 'Adiantado' : 'Atrasado';
}

export function gradeDetails(grade: ChordGrade) {
  if (grade.correct) return 'Acorde correto';
  const parts = [];
  if (grade.missing.length) parts.push(`${grade.missing.length === 1 ? 'Faltou' : 'Faltaram'} ${grade.missing.join(', ')}`);
  if (grade.extra.length) parts.push(`${grade.extra.length === 1 ? 'Nota extra' : 'Notas extras'} · ${grade.extra.join(', ')}`);
  if (grade.bass) {
    const { expected, played } = grade.bass;
    if (played && !grade.missing.length && !grade.extra.length) {
      return `Notas corretas. Você tocou ${played} no baixo. O exercício pedia ${expected}`;
    }
    parts.push(`Baixo esperado · ${expected}${played ? ` (você tocou ${played})` : ''}`);
  }
  return parts.join('. ');
}

export function voicingLabel(voicing: Voicing) {
  return voicing.notes.map(noteName).join(' – ') + (voicing.bass ? ` · Baixo em ${noteName(voicing.bass)}` : '');
}

export function preferredResponse(current: ChordResponse | undefined, next: ChordResponse) {
  if (!current) return next;
  const cost = (entry: ChordResponse) => entry.grade.missing.length + entry.grade.extra.length + Number(Boolean(entry.grade.bass));
  const difference = cost(next) - cost(current);
  return difference < 0 || (difference === 0 && Math.abs(next.offset ?? 0) < Math.abs(current.offset ?? 0))
    ? next : current;
}
