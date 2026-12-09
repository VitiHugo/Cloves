export interface Pitch {
  letter: string;
  octave: number;
  accidental: number;
  step: number;
  midi: number;
}
export interface Triad {
  label: string;
  symbol: string;
  minor: boolean;
  tones: Pitch[];
}
export interface Key {
  count: number;
  major: Pitch;
  minor: Pitch;
  majorName: string;
  minorName: string;
}
export type ScaleMode = 'major' | 'minor';
export interface AnswerGroup {
  title?: string;
  choices: string[];
  answer: string;
}
export interface InversionQuestion {
  chord: Triad;
  position: number;
  notes: Pitch[];
  groups: AnswerGroup[];
}
export interface KeyQuestion {
  key: Key;
  title: string;
  prompt: string;
  excerpt?: { note: Pitch; beats: number }[];
  context?: string;
  groups: AnswerGroup[];
}

const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const solfege = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'];
const naturalPitches = [0, 2, 4, 5, 7, 9, 11];

export const accidentalSigns: Record<number, string> = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };
export const positions = ['Posição fundamental', '1ª inversão', '2ª inversão'];
export const ranks = ['fundamental', 'terça', 'quinta'];
export const levels = ['Guiado', 'Intermediário', 'Avançado'];
export const sessionLength = 8;

export function pitch(letter: string, octave: number, accidental = 0): Pitch {
  const index = letters.indexOf(letter);
  return {
    letter, octave, accidental,
    step: octave * 7 + index,
    midi: (octave + 1) * 12 + naturalPitches[index] + accidental,
  };
}

export function parseTone(symbol: string, octave = 4) {
  return pitch(symbol[0], octave, symbol.endsWith('#') ? 1 : symbol.endsWith('b') ? -1 : 0);
}

export function noteName(note: Pitch) {
  return solfege[letters.indexOf(note.letter)] + accidentalSigns[note.accidental];
}

function offset(note: Pitch, amount: number) {
  return pitch(note.letter, note.octave + amount, note.accidental);
}

export function toneAt(root: Pitch, degree: number, semitones: number) {
  const step = root.step + degree;
  const natural = pitch(letters[step % 7], Math.floor(step / 7));
  return pitch(natural.letter, natural.octave, root.midi + semitones - natural.midi);
}

function chord(symbol: string, minor: boolean): Triad {
  const root = parseTone(symbol);
  return {
    label: `${noteName(root)} ${minor ? 'menor' : 'maior'}`,
    symbol: symbol.replace('#', '♯').replace('b', '♭') + (minor ? 'm' : ''),
    minor,
    tones: [root, toneAt(root, 2, minor ? 3 : 4), toneAt(root, 4, 7)],
  };
}

export const chords = [
  chord('D', true), chord('C', false), chord('G', false), chord('A', true),
  chord('F', false), chord('E', true), chord('D', false), chord('C', true),
  chord('A', false), chord('E', false), chord('Bb', false), chord('G', true),
  chord('B', true), chord('F', true), chord('Ab', false), chord('F#', true),
  chord('Bb', true), chord('Eb', false), chord('Db', false), chord('B', false),
  chord('C#', false), chord('Gb', false), chord('D#', true), chord('C#', true),
];
export const dMinor = chords[0];

export function voiceChord(chord: Triad, position: number, spread = false) {
  const tones = [...chord.tones.slice(position), ...chord.tones.slice(0, position).map(tone => offset(tone, 1))];
  const candidate = spread ? [tones[0], tones[2], offset(tones[1], 1)] : tones;
  for (const shift of [0, -1]) {
    const arranged = candidate.map(tone => offset(tone, shift));
    if (arranged[0].step >= pitch('A', 3).step && arranged[arranged.length - 1].step <= pitch('D', 6).step) return arranged;
  }
  return tones;
}

const sharpPositions: [string, number][] = [['F', 5], ['C', 5], ['G', 5], ['D', 5], ['A', 4], ['E', 5], ['B', 4]];
const flatPositions: [string, number][] = [['B', 4], ['E', 5], ['A', 4], ['D', 5], ['G', 4], ['C', 5], ['F', 4]];
const majorKeys = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const relativeMinors = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];

export function signature(count: number) {
  const order = count > 0 ? sharpPositions : flatPositions;
  return order.slice(0, Math.abs(count)).map(([letter, octave]) => pitch(letter, octave, Math.sign(count)));
}

export const keys: Key[] = majorKeys.map((name, index) => {
  const count = index - 7;
  const major = parseTone(name);
  const minor = parseTone(relativeMinors[index]);
  return { count, major, minor, majorName: noteName(major) + ' maior', minorName: noteName(minor) + ' menor' };
});

export function signatureCount(count: number) {
  if (!count) return 'Sem sustenidos nem bemóis';
  const amount = Math.abs(count);
  const type = count > 0 ? (amount === 1 ? 'sustenido' : 'sustenidos') : (amount === 1 ? 'bemol' : 'bemóis');
  return `${amount} ${type}`;
}

export function scale(key: Key, mode: ScaleMode) {
  const pattern = mode === 'major' ? [0, 2, 4, 5, 7, 9, 11, 12] : [0, 2, 3, 5, 7, 8, 10, 12];
  return pattern.map((interval, degree) => toneAt(key[mode], degree, interval));
}

export function keyExplanation(key: Key) {
  const signs = signature(key.count).map(noteName).join(', ');
  const opening = key.count ? `A armadura tem ${signatureCount(key.count)} (${signs}).` : 'A armadura está vazia.';
  return `${opening} ${key.majorName} e ${key.minorName} compartilham essa armadura. A tônica menor, ${noteName(key.minor)}, fica três semitons abaixo da maior, ${noteName(key.major)}.`;
}

export function keyHint(key: Key) {
  if (key.count > 0) {
    const last = noteName(signature(key.count).at(-1)!);
    return `O último sustenido é ${last}. Suba um semitom a partir dele para achar a tônica maior. Depois desça três semitons a partir da tônica maior para achar a relativa menor.`;
  }
  if (key.count < -1) {
    return 'Com dois ou mais bemóis, o penúltimo bemol indica a tônica maior. A relativa menor começa três semitons abaixo.';
  }
  if (key.count === -1) return 'Com um único bemol (Si♭), a tonalidade maior é Fá maior. Desça três semitons para encontrar a relativa menor.';
  return 'A armadura vazia corresponde a Dó maior e à sua relativa menor. A relativa menor começa três semitons abaixo de Dó.';
}

export function frequency(midi: number) {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function shuffled<T>(values: readonly T[], random: () => number) {
  const items = [...values];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function choiceSet(correct: string, distractors: string[], random: () => number, count = 4) {
  const alternatives = [...new Set(distractors)].filter(answer => answer !== correct);
  return shuffled([correct, ...shuffled(alternatives, random).slice(0, count - 1)], random);
}

function inversionQuestion(chord: Triad, position: number, level: number, random: () => number): InversionQuestion {
  const notes = voiceChord(chord, position, level === 2 && random() < 0.58);
  const groups = [{ title: 'Posição do acorde', choices: positions, answer: positions[position] }];
  if (level === 2) {
    const nearby = chords.filter(item => item !== chord && (item.tones[0].letter === chord.tones[0].letter || item.tones.some(tone => tone.midi % 12 === notes[0].midi % 12)));
    const byRoot = chords.find(item => item.minor !== chord.minor && item.tones[0].midi === chord.tones[0].midi);
    const alternatives = shuffled(nearby.filter(item => item !== byRoot), random).slice(0, 3);
    if (byRoot) alternatives.unshift(byRoot);
    const otherLabels = [...alternatives, ...shuffled(chords, random)].map(item => item.label).filter(label => label !== chord.label);
    groups.unshift({ title: 'Nome do acorde', choices: shuffled([chord.label, ...[...new Set(otherLabels)].slice(0, 3)], random), answer: chord.label });
  }

  return { chord, position, notes, groups };
}

export function inversionSession(level: number, round = 0, random = Math.random) {
  const opening: [Triad, number][] = round === 0 && level === 0 ? [[dMinor, 1], [dMinor, 2], [dMinor, 0]] : [];
  const available = chords.slice(0, [8, 16, chords.length][level]);
  const chosen = shuffled(available, random).slice(0, sessionLength - opening.length);
  const rotation = shuffled([0, 1, 2], random);
  return [...opening, ...chosen.map((item, index): [Triad, number] => [item, rotation[index % rotation.length]])]
    .map(([item, position]) => inversionQuestion(item, position, level, random));
}

function pairName(key: Key) {
  return `${key.majorName} / ${key.minorName}`;
}

export function keySession(level: number, round = 0, random = Math.random): KeyQuestion[] {
  const core = keys.filter(key => Math.abs(key.count) <= [2, 4, 7][level]);
  const pool = level === 0 ? [...core, keys[4], keys[10]] : core;
  const circle = level === 2 ? shuffled(pool.filter(key => Math.abs(key.count) >= 5), random).slice(0, 3) : [];
  if (level === 0 && round === 0) circle.push(keys[6], keys[7], keys[8]);
  circle.push(...shuffled(pool.filter(key => !circle.includes(key)), random));
  while (circle.length < sessionLength) circle.push(...shuffled(pool, random));
  return circle.slice(0, sessionLength).map((selectedKey, index) => {
    const kind = ['pair', 'minor', 'major', 'context'][index % 4];
    const key = level === 0 && round === 0 && kind === 'context' ? keys[6] : selectedKey;
    const others = keys.filter(other => other !== key && Math.abs(other.count) <= [4, 5, 7][level]);
    if (kind === 'minor') return { key, title: 'Qual é a relativa menor?', prompt: `Encontre a tonalidade menor que compartilha a armadura de ${key.majorName}.`, groups: [{ choices: choiceSet(key.minorName, others.map(other => other.minorName), random), answer: key.minorName }] };
    if (kind === 'major') return { key, title: 'Qual é a relativa maior?', prompt: `Encontre a tonalidade maior que compartilha a armadura de ${key.minorName}.`, groups: [{ choices: choiceSet(key.majorName, others.map(other => other.majorName), random), answer: key.majorName }] };
    if (kind === 'context') {
      const mode = (index === 3) !== (round % 2 === 1) ? 'minor' : 'major';
      const tonic = noteName(key[mode]);
      const answer = mode === 'minor' ? key.minorName : key.majorName;
      const tones = scale(key, mode);
      const phrase = mode === 'minor' ? [0, 2, 4, 5, 1, 0] : [0, 2, 3, 4, 1, 0];
      const excerpt = phrase.map((degree, i) => ({ note: tones[degree], beats: i === phrase.length - 1 ? 2 : 1 }));
      return {
        key, excerpt, title: 'Qual é a tonalidade do trecho?',
        prompt: 'Leia ou ouça a melodia. A última nota é o ponto de repouso neste trecho. Use-a como tônica.',
        context: `Neste trecho, a melodia repousa em ${tonic}. Como essa é a tônica de ${answer}, ela distingue as duas relativas.`,
        groups: [{ choices: shuffled([key.majorName, key.minorName], random), answer }],
      };
    }
    return { key, title: 'Quais tonalidades compartilham esta armadura?', prompt: 'Observe os sinais depois da clave e escolha o par de tonalidades relativas.', groups: [{ choices: choiceSet(pairName(key), others.map(pairName), random), answer: pairName(key) }] };
  });
}
