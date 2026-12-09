import type { Key, Pitch } from './music.ts';
import { keys, noteName, pitch, scale, signature } from './music.ts';

export const patternTypes = [
  { id: 'triad', label: 'Tríade fundamental', about: 'Terça + terça. Em posição fechada, as três notas ficam em linhas consecutivas ou em espaços consecutivos.', steps: [0, 2, 4] },
  { id: 'first', label: 'Tríade em 1ª inversão', about: 'Terça + quarta. Leia do grave ao agudo: o salto maior vem por último.', steps: [0, 2, 5] },
  { id: 'second', label: 'Tríade em 2ª inversão', about: 'Quarta + terça. Leia do grave ao agudo: o salto maior vem primeiro.', steps: [0, 3, 5] },
  { id: 'power', label: 'Arpejo de power chord', about: 'Quinta + quarta. A primeira e a última nota têm o mesmo nome, separadas por uma oitava.', steps: [0, 4, 7] },
  { id: 'scale', label: 'Trecho de escala', about: 'Segundas consecutivas. Cada nota vai à posição vizinha, alternando linha e espaço. Neste desenho, o trecho sobe e depois volta.', steps: [0, 1, 2, 3, 4, 3, 2, 1, 0] },
];

const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const distances = ['a mesma nota', '2ª', '3ª', '4ª', '5ª', '6ª', '7ª', '8ª'];
const doMajor = keys[7];

export const violinKeys = keys.filter(key => [1, 3].includes(key.count));
export const recognitionChoices = patternTypes.map(({ label }) => label);

export function inKey(step: number, key: Key) {
  const letter = letters[step % 7];
  const accidental = signature(key.count).find(note => note.letter === letter)?.accidental ?? 0;
  return pitch(letter, Math.floor(step / 7), accidental);
}

function pattern(typeId: string, start: Pitch, key: Key, stacked = false) {
  const type = patternTypes.find(item => item.id === typeId)!;
  return { type, key, stacked, notes: type.steps.map(offset => inKey(start.step + offset, key)) };
}

export const recognition = [
  pattern('triad', pitch('D', 4), doMajor),
  pattern('triad', pitch('E', 4), doMajor),
  pattern('triad', pitch('A', 4), doMajor),
  pattern('power', pitch('D', 4), violinKeys[0]),
  pattern('scale', pitch('G', 4), violinKeys[0]),
  pattern('first', pitch('F', 4), doMajor, true),
  pattern('second', pitch('A', 4), doMajor, true),
  pattern('power', pitch('A', 4), violinKeys[1]),
  pattern('first', pitch('D', 4), violinKeys[0]),
  pattern('scale', pitch('A', 4), violinKeys[1]),
  pattern('second', pitch('A', 4), violinKeys[1]),
];

export const readByAnchor = [
  pattern('scale', pitch('G', 4), violinKeys[0]),
  pattern('triad', pitch('A', 4), violinKeys[1]),
  pattern('power', pitch('D', 4), violinKeys[0]),
  pattern('first', pitch('C', 5), violinKeys[1]),
  pattern('second', pitch('E', 4), violinKeys[1]),
  pattern('scale', pitch('A', 4), violinKeys[1]),
  pattern('triad', pitch('G', 4), violinKeys[0]),
  pattern('scale', pitch('D', 4), violinKeys[0]),
  pattern('first', pitch('F', 4), doMajor),
  pattern('second', pitch('D', 4), violinKeys[0]),
];

export function noteChoices(key: Key) {
  const tones = scale(key, 'major').slice(0, 7);
  return [...tones].sort((a, b) => letters.indexOf(a.letter) - letters.indexOf(b.letter)).map(noteName);
}

export function describeMove(from: Pitch, to: Pitch) {
  const delta = to.step - from.step;
  if (!delta) return 'A nota se repete na mesma posição.';
  const relation = delta > 0 ? 'acima' : 'abaixo';
  const size = Math.abs(delta);
  if (size === 1) return `A próxima nota está um passo ${relation}, na posição vizinha.`;
  return `A próxima nota está uma ${distances[size]} ${relation} da anterior.`;
}

const sightMotifs = [
  { steps: [0, 1, 2, 3], beats: [1, 1, 1, 1] },
  { steps: [0, 2, 4], beats: [1, 1, 2] },
  { steps: [4, 3, 2, 1], beats: [1, 1, 1, 1] },
  { steps: [0, 4, 7], beats: [1, 1, 2] },
  { steps: [4, 2, 0], beats: [1, 1, 2] },
  { steps: [2, 3, 4], beats: [2, 1, 1] },
  { steps: [2, 4, 7], beats: [1, 1, 2] },
  { steps: [7, 6, 5, 4], beats: [1, 1, 1, 1] },
  { steps: [4, 7, 4], beats: [1, 2, 1] },
  { steps: [1, 2, 1, 0], beats: [1, 1, 1, 1] },
  { steps: [7, 4, 0], beats: [1, 1, 2] },
  { steps: [4, 3, 2, 0], beats: [1, 1, 1, 1] },
];
const sightPairs = [
  [0, 11], [1, 4], [3, 10], [6, 7], [2, 9], [5, 4],
  [8, 2], [3, 7], [0, 9], [5, 10], [8, 11], [1, 7],
];

export function sightDeck(random = Math.random, previous?: number) {
  const order = sightPairs.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order[0] === previous) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

export function sightPhrase(key: Key, index: number) {
  const tones = scale(key, 'major');
  return sightPairs[index].flatMap(motifIndex => {
    const { steps, beats } = sightMotifs[motifIndex];
    return steps.map((step, i) => ({ note: tones[step], beats: beats[i] }));
  });
}
