import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  openingAnswer, roundReminder, guidedQuestion, harmonyChord, harmonyMatches, harmonyRound, phases, transposeOptions,
} from '../src/harmony.ts';
import { keys } from '../src/music.ts';

const [c, g, d] = keys.slice(7, 10);
const modulo = number => number % 12;
const right = question => question.options.filter(option => option.correct).map(option => option.label);
const symbols = phrase => phrase.map(chord => chord.symbol);
const fixed = () => .99;

test('Cada fase tem um exemplo e cinco exercícios', () => {
  assert.equal(phases.length, 5);
  phases.forEach((_, phase) => {
    assert.ok(guidedQuestion(phase).explanation);
    const round = harmonyRound(phase, fixed);
    assert.equal(round.length, 5);
    assert.equal(new Set(round.map(question => question.key.majorName)).size, 5);
  });
});

test('Fase 1 varia a escuta sem revelar a resposta pela duração', () => {
  assert.deepEqual(guidedQuestion(0).phrases.map(phrase => phrase.length).sort(), [2, 3]);
  for (const seed of [.01, .2, .49, .76, .99]) {
    const round = harmonyRound(0, () => seed);
    assert.deepEqual(round.map(q => q.listening), ['pair', 'pair', 'single', 'single', 'tonic']);
    for (const q of round.slice(0, 2)) {
      const [a, b] = q.phrases;
      assert.equal(a.length, b.length);
      assert.deepEqual(new Set([a.at(-1).numeral, b.at(-1).numeral]), new Set(['I', 'V']));
      assert.deepEqual(right(q), [a.at(-1).numeral === 'I' ? 'Trecho A' : 'Trecho B']);
    }
    const endings = round[1].phrases.map(p => p.at(-1).notes.at(-1).midi);
    assert.equal(endings[0], endings[1]);
    assert.equal(new Set(round.slice(2, 4).map(q => q.phrases[0].at(-1).numeral)).size, 2);
    for (const q of round.slice(2, 4)) {
      assert.deepEqual(right(q), [q.phrases[0].at(-1).numeral === 'I' ? 'Repousa na tônica' : 'Para na dominante']);
    }
    const final = round[4];
    assert.deepEqual(final.options.filter(o => o.correct).map(o => o.pitchClass), [final.key.major.midi % 12]);
    assert.equal(final.phrases[0].at(-1).numeral, 'V');
    assert.notEqual(final.phrases[0].at(-1).notes.at(-1).midi % 12, final.key.major.midi % 12);
  }
});

test('As cinco fases variam as respostas musicais em reinícios consecutivos', () => {
  let seed = 168;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
  for (const phase of [0, 1, 2, 3, 4]) {
    let previous = '';
    let lastAnswers = '';
    const perPosition = Array.from({ length: 5 }, () => new Set());
    for (let n = 0; n < 200; n++) {
      const round = harmonyRound(phase, random, previous);
      const answers = round.map(q => q.listening ? right(q)[0] : openingAnswer(q));
      assert.notEqual(JSON.stringify(answers), lastAnswers);
      if (phase !== 0) assert.notEqual(openingAnswer(round[0]), previous);
      if (phase === 2) {
        const roles = new Map();
        for (const q of round) {
          const chord = q.phrases[0][q.focus];
          const set = roles.get(chord.symbol) ?? new Set();
          set.add(chord.numeral);
          roles.set(chord.symbol, set);
        }
        assert.ok([...roles.values()].some(set => set.size === 3));
      }
      if (phase === 1) assert.equal(new Set(answers).size, 3);
      answers.forEach((answer, i) => perPosition[i].add(answer));
      previous = roundReminder(round);
      lastAnswers = JSON.stringify(answers);
    }
    for (const answers of perPosition) assert.ok(answers.size >= (phase === 1 ? 3 : 2));
  }
});

test('IV e ii são aceitos antes do V7 e cada opção tem seu áudio', () => {
  const example = guidedQuestion(3);
  assert.deepEqual(new Set(right(example)), new Set(['F', 'Dm']));
  assert.deepEqual(example.phrases.map(symbols), [['C', 'F', 'G7', 'C'], ['C', 'Dm', 'G7', 'C']]);
  const pitches = example.phrases[0][2].notes.map(note => modulo(note.midi));
  assert.deepEqual(pitches, [7, 11, 2, 5]);
});

test('Transposição e correção MIDI verificam cada grau e aceitam inversões', () => {
  const example = guidedQuestion(4);
  assert.deepEqual(example.phrases.map(symbols), [['C', 'F', 'G7', 'C'], ['G', 'C', 'D7', 'G']]);
  assert.deepEqual(harmonyChord(g, 'V7').notes.map(note => modulo(note.midi)), [2, 6, 9, 0]);
  assert.deepEqual(harmonyChord(d, 4).notes.map(note => modulo(note.midi)), [7, 11, 2]);
  assert.deepEqual(harmonyChord(c, 7).notes.map(note => modulo(note.midi)), [11, 2, 5]);
  for (const exercise of [example, ...harmonyRound(4, fixed)]) {
    for (const [index, step] of exercise.sequence.entries()) {
      const chord = exercise.phrases[1][index];
      const options = transposeOptions(exercise.target, step, fixed);
      assert.equal(new Set(options.map(option => option.label)).size, 4);
      assert.deepEqual(options.filter(option => option.correct).map(option => option.label), [chord.symbol]);
      const midi = chord.notes.map(note => note.midi);
      assert.equal(harmonyMatches(chord, [midi[0] + 12, ...midi.slice(1), midi[1] + 12]), true);
      assert.equal(harmonyMatches(chord, midi.slice(0, -1)), false);
      assert.equal(harmonyMatches(chord, [...midi, midi[0] + 1]), false);
    }
  }
});
