import { accidentalSigns, keys, noteName, pitch, scale, shuffled, toneAt } from './music.ts';
import type { Key, Pitch } from './music.ts';

type Degree = 1 | 2 | 4 | 5 | 7;
type Step = Degree | 'V7';
export type Phase = 0 | 1 | 2 | 3 | 4;
type AnswerMode = 'role' | 'degree' | 'both' | 'progression';
export interface HarmonyChord {
  symbol: string;
  numeral: string;
  notes: Pitch[];
}
interface Option {
  label: string;
  correct: boolean;
  pitchClass?: number;
}
export interface HarmonyQuestion {
  key: Key;
  prompt: string;
  explanation: string;
  phrases: HarmonyChord[][];
  listening?: 'pair' | 'single' | 'tonic';
  focus?: number;
  options: Option[];
  target?: Key;
  sequence?: Step[];
  answerMode?: AnswerMode;
  bassOnly?: boolean;
}

export const phases = [
  { title: 'Encontre a tônica', goal: 'Compare uma frase que fica em suspenso com outra que volta à tônica.' },
  { title: 'Ouça a preparação', goal: 'Reconheça tônica, predominante (ii/IV) e dominante pelo som e pelo baixo.' },
  { title: 'Mesmo acorde, outra função', goal: 'Use a tonalidade para descobrir o grau e a função de um acorde.' },
  { title: 'Complete pela função', goal: 'Experimente o IV e o ii como duas formas de preparar a dominante.' },
  { title: 'Transponha e toque', goal: 'Repita uma sequência de graus em outra tonalidade.' },
] as const;
export const phaseGoal = 4;
export const questionsPerPhase = 5;

const numerals: Record<Step, string> = { 1: 'I', 2: 'ii', 4: 'IV', 5: 'V', 7: 'vii°', V7: 'V7' };
const functions: Record<Degree, string> = { 1: 'Tônica', 2: 'Predominante', 4: 'Predominante', 5: 'Dominante', 7: 'Dominante' };
const practiceKeys = [7, 8, 9, 6, 5, 10].map(index => keys[index]);
const [c] = practiceKeys;
const arrival: Step[] = [1, 4, 'V7', 1];

export function harmonyChord(key: Key, step: Step): HarmonyChord {
  const degree = step === 'V7' ? 5 : step;
  const tone = scale(key, 'major')[degree - 1];
  // Keep the full chord in a readable treble register when its root approaches octave 5.
  const root = tone.midi >= 69 ? { ...tone, midi: tone.midi - 12, octave: tone.octave - 1, step: tone.step - 7 } : tone;
  const notes = [root, toneAt(root, 2, degree === 2 || degree === 7 ? 3 : 4), toneAt(root, 4, degree === 7 ? 6 : 7)];
  if (step === 'V7') notes.push(toneAt(root, 6, 10));
  const suffix = step === 'V7' ? '7' : degree === 2 ? 'm' : degree === 7 ? '°' : '';
  return { symbol: root.letter + accidentalSigns[root.accidental] + suffix, numeral: numerals[step], notes };
}

const phrase = (key: Key, steps: readonly Step[]) => steps.map(step => harmonyChord(key, step));
const functionalLabel = (degree: Degree) => numerals[degree] + ' · ' + functions[degree];

export function harmonyMatches(chord: HarmonyChord, midi: readonly number[]) {
  const actual = new Set(midi.map(note => note % 12));
  return actual.size === chord.notes.length && chord.notes.every(note => actual.has(note.midi % 12));
}

export function transposeOptions(key: Key, step: Step, random: () => number) {
  const pool: Step[] = [1, 2, 4, 5, 'V7', 7];
  return shuffled([step, ...shuffled(pool.filter(other => other !== step), random).slice(0, 3)], random).map(other => {
    const { symbol } = harmonyChord(key, other);
    return { label: symbol, correct: step === other };
  });
}

// Place the chosen melody note above a complete triad in root position.
function withMelody(chord: HarmonyChord, melody: Pitch): HarmonyChord {
  const root = chord.notes[0];
  let top = melody;
  while (top.midi < root.midi + 7) top = pitch(top.letter, top.octave + 1, top.accidental);
  const notes = chord.notes.filter(note => note.midi !== top.midi);
  return { ...chord, notes: [...notes, top].sort((a, b) => a.midi - b.midi) };
}

function listeningRound(order: Key[], random: () => number): HarmonyQuestion[] {
  const endings = shuffled([true, false], random);
  return order.slice(0, 5).map((key, index) => {
    const tones = scale(key, 'major');
    if (index === 4) {
      const melody = shuffled([[2, 4, 1, 6], [4, 2, 6, 1], [2, 4, 6, 1]], random)[0];
      const notes = phrase(key, [1, 1, 5, 5]).map((chord, i) => withMelody(chord, tones[melody[i]]));
      return {
        key, listening: 'tonic', phrases: [notes],
        prompt: 'Que nota traria repouso ao final? Cante-a e escolha a nota ou toque uma tecla.',
        explanation: `O trecho está em ${key.majorName} e para na dominante. A nota de repouso é ${noteName(key.major)}, a tônica.`,
        options: shuffled([tones[0], ...shuffled(tones.slice(1, 7), random).slice(0, 3)], random)
          .map(note => ({ label: noteName(note), pitchClass: note.midi % 12, correct: note === tones[0] })),
      };
    }
    const prefix = shuffled<Step[]>([[1, 1], [1, 5], [1, 5, 1], [1, 1, 5, 1]], random)[0];
    const closed = phrase(key, [...prefix, 5, 1]);
    const open = phrase(key, [...prefix, 1, 5]);
    if (index < 2) {
      const sharedTop = index === 1;
      if (sharedTop) {
        const tonic = closed.at(-1)!;
        const dominant = open.at(-1)!;
        let common = tonic.notes[2];
        while (common.midi < dominant.notes[2].midi) common = pitch(common.letter, common.octave + 1, common.accidental);
        closed[closed.length - 1] = withMelody(tonic, common);
        open[open.length - 1] = withMelody(dominant, common);
      }
      const phrases = shuffled([closed, open], random);
      const name = phrases[0] === closed ? 'A' : 'B';
      return {
        key, listening: 'pair', phrases, prompt: 'Qual trecho volta à tônica no final?',
        explanation: `O trecho ${name} termina em V–I e chega a ${key.majorName}. O outro termina em V.` +
          (sharedTop ? ` Ambos terminam com ${noteName(tones[4])} na voz aguda. Ouça como o baixo muda o sentido dessa nota.` : ''),
        options: phrases.map((item, i) => ({ label: i ? 'Trecho B' : 'Trecho A', correct: item === closed })),
      };
    }
    const resolves = endings[index - 2];
    return {
      key, listening: 'single', phrases: [resolves ? closed : open], prompt: 'Como termina esta frase?',
      explanation: resolves ? `O último movimento é V–I. A frase repousa em ${key.majorName}.`
        : `O último movimento é I–V. A frase para na dominante de ${key.majorName}.`,
      options: [{ label: 'Repousa na tônica', correct: resolves }, { label: 'Para na dominante', correct: !resolves }],
    };
  });
}

function question(phase: Phase, key: Key, variant: number, random: () => number, targetShift = 1): HarmonyQuestion {
  if (phase === 0) {
    const resolved = variant % 2;
    const tonic = harmonyChord(key, 1);
    const dominant = harmonyChord(key, 5);
    const phrases = [phrase(key, [1, 5]), phrase(key, [1, 5, 1])];
    if (resolved === 0) phrases.reverse();
    const selected = ['A', 'B'][resolved];
    return {
      key, phrases, prompt: 'Qual trecho termina com sensação de chegada?',
      options: ['Trecho A', 'Trecho B'].map((label, index) => ({ label, correct: index === resolved })),
      explanation: `O trecho ${selected} volta a ${noteName(tonic.notes[0])}, a tônica (I). O outro para em ${noteName(dominant.notes[0])}, a dominante (V), e deixa a frase em suspenso.`,
    };
  }
  if (phase === 1) {
    const patterns: { degrees: Degree[]; focus: number }[] = [
      { degrees: [1, 4, 5, 1], focus: 1 },
      { degrees: [1, 2, 5, 1], focus: 1 },
      { degrees: [1, 4, 5, 1], focus: 2 },
      { degrees: [1, 2, 4, 5, 1], focus: 2 },
      { degrees: [1, 4, 1, 2, 5, 1], focus: 3 },
      { degrees: [1, 4, 5, 1], focus: 3 },
    ];
    const chosen = patterns[variant % patterns.length];
    const degrees = chosen.degrees;
    const focus = chosen.focus;
    const degree = degrees[focus];
    const chord = harmonyChord(key, degree);
    const reason = degree === 1 ? 'é o ponto de chegada da frase' : degree === 2 || degree === 4
      ? 'prepara a passagem para a dominante' : 'cria expectativa e conduz de volta à tônica';
    const answerMode: AnswerMode = variant % 3 === 1 ? 'degree' : 'role';
    const roleLabel = degree === 1 ? 'Tônica · repouso' : degree === 2 || degree === 4
      ? 'Predominante · preparação' : 'Dominante · tensão';
    const answerOptions = answerMode === 'role'
      ? [
          { label: 'Tônica · repouso', correct: degree === 1 },
          { label: 'Predominante · preparação', correct: degree === 2 || degree === 4 },
          { label: 'Dominante · tensão', correct: degree === 5 },
        ]
      : ([2, 4, 5] as const).map(value => ({
          label: `${numerals[value]} · ${harmonyChord(key, value).symbol}`,
          correct: degree === value,
        }));
    return {
      key, focus, phrases: [phrase(key, degrees)], answerMode, bassOnly: variant % 2 === 1,
      prompt: answerMode === 'degree'
        ? 'Acompanhe a frase e identifique o grau do acorde em destaque.'
        : `Qual papel o acorde em destaque exerce? ${variant % 2 === 1 ? 'Siga apenas o baixo.' : ''}`,
      explanation: `Em ${key.majorName}, ${chord.symbol} é ${functionalLabel(degree)} (${roleLabel.toLocaleLowerCase('pt-BR')}) e ${reason}. ` +
        (degree === 2 || degree === 4 ? 'ii e IV pertencem à família predominante, que prepara a dominante.' : ''),
      options: shuffled(answerOptions, random),
    };
  }
  if (phase === 2) {
    const prefix = shuffled<Degree[]>([[1, 5, 1], [1, 4, 1], [1]], random)[0];
    const degrees: Degree[] = [...prefix, 4, 5, 1];
    const focus = prefix.length + variant;
    const degree = degrees[focus];
    const chord = harmonyChord(key, degree);
    const answerMode: AnswerMode = variant % 3 === 0 ? 'role' : variant % 3 === 1 ? 'degree' : 'both';
    const validDegrees = [1, 2, 4, 5] as const;
    const options = answerMode === 'role'
      ? [
          { label: 'Tônica', correct: degree === 1 },
          { label: 'Predominante', correct: degree === 2 || degree === 4 },
          { label: 'Dominante', correct: degree === 5 },
        ]
      : answerMode === 'degree'
        ? shuffled(validDegrees, random).map(value => ({ label: numerals[value], correct: degree === value }))
        : shuffled(([1, 4, 5] as const).map(value => ({ label: functionalLabel(value), correct: degree === value })), random);
    return {
      key, focus, phrases: [phrase(key, degrees)], answerMode,
      prompt: answerMode === 'role'
        ? `O acorde ${chord.symbol} está em qual família funcional nesta tonalidade?`
        : answerMode === 'degree'
          ? `Qual é o grau de ${chord.symbol} em ${key.majorName}?`
          : `Qual é o grau e a função de ${chord.symbol} nesta tonalidade?`,
      explanation: `Em ${key.majorName}, ${chord.symbol} é ${functionalLabel(degree)}. ` +
        (degree === 1 ? 'A tônica é o ponto de repouso.' : degree === 2 || degree === 4
          ? 'ii e IV pertencem à família predominante: preparam a dominante.'
          : 'A dominante cria expectativa de retorno à tônica.'),
      options,
    };
  }
  if (phase === 3) {
    const iv = harmonyChord(key, 4).symbol;
    const ii = harmonyChord(key, 2).symbol;
    if (variant % 2 === 1) {
      const validPrep: Step = random() < .5 ? 4 : 2;
      const candidates: { steps: Step[]; correct: boolean }[] = [
        { steps: [1, validPrep, 'V7', 1], correct: true },
        { steps: [1, 'V7', validPrep, 1], correct: false },
        { steps: [1, validPrep, 1, 'V7'], correct: false },
      ];
      const arranged = shuffled(candidates, random);
      return {
        key, phrases: arranged.map(item => phrase(key, item.steps)), answerMode: 'progression',
        prompt: 'Qual frase segue a jornada Tônica → Preparação → Dominante → Tônica?',
        explanation: `A frase correta é ${numerals[1]} – ${numerals[validPrep]} – V7 – ${numerals[1]}. ` +
          `${iv} (IV) e ${ii} (ii) podem fazer a preparação; a dominante vem depois e resolve na tônica.`,
        options: arranged.map((item, index) => ({ label: `Frase ${String.fromCharCode(65 + index)}`, correct: item.correct })),
      };
    }
    return {
      key, focus: 1, phrases: [phrase(key, arrival), phrase(key, [1, 2, 'V7', 1])], answerMode: 'both',
      prompt: 'Qual acorde pode preparar a dominante no espaço em branco? Escolha uma opção.',
      explanation: `${iv} (IV) e ${ii} (ii) preparam a chegada a ${harmonyChord(key, 'V7').symbol} (V7). Ouça as duas versões para comparar.`,
      options: shuffled(([1, 2, 4, 5] as const).map(step => ({
        label: harmonyChord(key, step).symbol, correct: step === 2 || step === 4,
      })), random),
    };
  }
  const target = practiceKeys[(practiceKeys.indexOf(key) + targetShift) % practiceKeys.length];
  const sequence: Step[] = variant === 0 ? arrival : [1, 2, 'V7', 1];
  return {
    key, target, sequence, phrases: [phrase(key, sequence), phrase(target, sequence)],
    prompt: `Toque os mesmos graus em ${target.majorName}. Escolha ou toque um acorde de cada vez.`,
    explanation: `Em ${target.majorName}, ${sequence.map(step => numerals[step]).join(' – ')} vira ${phrase(target, sequence).map(chord => chord.symbol).join(' – ')}.`,
    options: [],
  };
}

export function guidedQuestion(phase: Phase) {
  return question(phase, c, phase === 2 ? 1 : 0, () => .99);
}

// Track musical answers independently of the displayed order of the buttons.
export function openingAnswer(q: HarmonyQuestion) {
  if (q.listening) return q.key.majorName;
  if (q.target) return q.phrases[1][0].symbol;
  return q.options.filter(option => option.correct).map(option => option.label).sort().join('|');
}

export function harmonyRound(phase: Phase, random = Math.random, previous = '') {
  const order = shuffled(practiceKeys, random);
  if (phase === 0) {
    const [firstKey, lastKey] = previous.split('|');
    // Keep the pedagogical sequence, but vary the opening key and the final tonic.
    if (order[0].majorName === firstKey) [order[0], order[1]] = [order[1], order[0]];
    if (order[4].majorName === lastKey) [order[4], order[5]] = [order[5], order[4]];
    return listeningRound(order, random);
  }

  let round: HarmonyQuestion[];
  if (phase === 2) {
    // Choose a chord that can play all three roles in the available keys.
    const roles = [4, 5, 1] as const;
    const groups = practiceKeys.map(home => roles.map(degree => practiceKeys.find(key =>
      harmonyChord(key, degree).symbol === harmonyChord(home, 1).symbol)));
    const contexts = shuffled(groups.filter(group => group.every(key => key !== undefined)), random)[0];
    const core = contexts.map((key, variant) => question(phase, key!, variant, random));
    const extras = order.filter(key => !contexts.includes(key)).slice(0, 2)
      .map(key => question(phase, key, Math.floor(random() * 3), random));
    round = shuffled([...core, ...extras], random);
  } else {
    const variants = phase === 1
      ? shuffled([0, 1, 2, Math.floor(random() * 6), Math.floor(random() * 6)], random)
      : shuffled([0, 0, 1, 1, Math.floor(random() * 2)], random);
    const targetShift = 1 + Math.floor(random() * (practiceKeys.length - 1));
    round = order.slice(0, questionsPerPhase).map((key, i) => question(phase, key, variants[i], random, targetShift));
  }
  if (openingAnswer(round[0]) === previous) {
    const next = round.findIndex(q => openingAnswer(q) !== previous);
    if (next > 0) [round[0], round[next]] = [round[next], round[0]];
  }
  return round;
}

export function roundReminder(round: HarmonyQuestion[]) {
  return round[0].listening ? round[0].key.majorName + '|' + round[4].key.majorName : openingAnswer(round[0]);
}
