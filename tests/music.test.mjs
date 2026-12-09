import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chordRound, gradeChord, gradeDetails, playChoice, voicingLabel } from '../src/chords-quiz.ts';
import { chords, keys, keySession, scale, signature, voiceChord } from '../src/music.ts';
import { melodyStaff, staff } from '../src/notation.ts';

// Open Music Theory, Triads and seventh chords:
// https://hybrid-pedagogy.github.io/openmusictheory/triads.html
// Major-scale degrees 1, 3, 5 and 7 written out independently of the generator.
const majorDegrees = {
  C: 'C E G B', 'C♯': 'C♯ E♯ G♯ B♯', 'D♭': 'D♭ F A♭ C', D: 'D F♯ A C♯',
  'D♯': 'D♯ F𝄪 A♯ C𝄪', 'E♭': 'E♭ G B♭ D', E: 'E G♯ B D♯', F: 'F A C E',
  'F♯': 'F♯ A♯ C♯ E♯', 'G♭': 'G♭ B♭ D♭ F', G: 'G B D F♯', 'G♯': 'G♯ B♯ D♯ F𝄪',
  'A♭': 'A♭ C E♭ G', A: 'A C♯ E G♯', 'B♭': 'B♭ D F A', B: 'B D♯ F♯ A♯',
};
const accidentalNames = ['𝄫', '♭', '', '♯', '𝄪'];
const classOf = midi => ((midi % 12) + 12) % 12;
const spell = note => note.letter + accidentalNames[note.accidental + 2];
function lower(note) {
  const [letter, sign = ''] = [...note];
  return letter + accidentalNames[accidentalNames.indexOf(sign) - 1];
}
function pitchClass(note) {
  const [letter, sign = ''] = [...note];
  return classOf('C_D_EF_G_A_B'.indexOf(letter) + accidentalNames.indexOf(sign) - 2);
}
function expectedNotes(symbol) {
  const [, root, quality = ''] = /^([A-G][♯♭]?)(maj7|m7|7|m)?$/u.exec(symbol);
  const [, third, fifth, seventh] = majorDegrees[root].split(' ');
  const notes = [root, quality === 'm' || quality === 'm7' ? lower(third) : third, fifth];
  if (quality.endsWith('7')) notes.push(quality === 'maj7' ? seventh : lower(seventh));
  return notes;
}
function seededRandom() {
  let state = 941;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const expectedByRepertoire = { triads: new Set(), sevenths: new Set(), inversions: new Set() };
for (const [kinds, roots] of [
  [['', 'maj7', '7'], 'C D♭ D E♭ E F F♯ G A♭ A B♭ B'],
  [['m', 'm7'], 'C C♯ D E♭ E F F♯ G G♯ A B♭ B'],
]) {
  for (const kind of kinds) {
    for (const root of roots.split(' ')) {
      const cipher = root + kind;
      expectedByRepertoire[kind.endsWith('7') ? 'sevenths' : 'triads'].add(cipher);
      for (const bass of expectedNotes(cipher).slice(1)) {
        expectedByRepertoire.inversions.add(cipher + '/' + bass);
      }
    }
  }
}

for (const [repertoire, expectedSymbols] of Object.entries(expectedByRepertoire)) {
  test(`Cifras no pulso – ${repertoire} (${expectedSymbols.size})`, () => {
    const random = seededRandom();
    const seen = new Set();
    for (let i = 0; i < 700 && seen.size < expectedSymbols.size; i++) {
      const exercises = chordRound(repertoire, false, random);
      assert.equal(exercises.length, 6);
      assert.equal(new Set(exercises.map(chord => chord.symbol)).size, 6);
      for (const chord of exercises) {
        if (seen.has(chord.symbol)) continue;
        seen.add(chord.symbol);
        const [cipher, bass] = chord.symbol.split('/');
        const expected = expectedNotes(cipher);
        assert.deepEqual(chord.target.notes.map(spell), expected, chord.symbol);
        assert.equal(chord.target.bass && spell(chord.target.bass), bass, chord.symbol);
        const midi = playChoice(chord.target);
        assert.deepEqual(midi.map(classOf), expected.map(pitchClass), chord.symbol);
        assert.equal(classOf(Math.min(...midi)), pitchClass(bass ?? expected[0]), chord.symbol);
        assert.equal(new Set(chord.choices.map(choice => voicingLabel(choice))).size, 4, chord.symbol);
        for (const requireRoot of [false, true]) {
          assert.equal(chord.choices.filter(choice => gradeChord(chord, playChoice(choice), requireRoot).correct).length, 1, chord.symbol);
        }
      }
    }
    assert.deepEqual(seen, expectedSymbols);
  });
}

test('Tríades na pauta preservam a grafia e a nota mais grave das inversões', () => {
  for (const chord of chords) {
    const expected = expectedNotes(chord.symbol);
    assert.deepEqual(chord.tones.map(spell), expected);
    for (const position of [0, 1, 2]) {
      for (const spread of [false, true]) {
        const notes = voiceChord(chord, position, spread);
        assert.equal(spell(notes[0]), expected[position], chord.symbol);
        assert.equal(notes[0].midi, Math.min(...notes.map(note => note.midi)), chord.symbol);
        assert.deepEqual(new Set(notes.map(spell)), new Set(expected));
      }
    }
  }
});

test('Correção por MIDI distingue notas, fundamental e baixo indicado', () => {
  const dm = chordRound('triads', true)[0];
  const dm7OverF = chordRound('inversions', true)[0];
  assert.equal(gradeChord(dm, [53, 57, 62]).correct, true);
  const wrongBass = gradeChord(dm, [53, 57, 62], true);
  assert.equal(wrongBass.correct, false);
  assert.deepEqual(wrongBass.bass, { played: 'Fá', expected: 'Ré' });
  assert.match(gradeDetails(wrongBass), /Notas corretas.*Fá no baixo.*pedia Ré/);
  assert.equal(gradeChord(dm, [62, 65, 69, 74], true).correct, true);
  assert.equal(gradeChord(dm, [62, 66, 69], true).correct, false);
  for (const requireRoot of [false, true]) {
    assert.equal(gradeChord(dm7OverF, [53, 57, 60, 62], requireRoot).correct, true);
    assert.equal(gradeChord(dm7OverF, [50, 53, 57, 60], requireRoot).correct, false);
  }
});

// Open Music Theory, Major and Minor Scales, Scale Degrees, and Key Signatures:
// https://pressbooks.nebraska.edu/openmusictheory/chapter/major-scales/
// https://viva.pressbooks.pub/cmus120emu/chapter/minor-scales/
const relatives = [
  'C♭ A♭', 'G♭ E♭', 'D♭ B♭', 'A♭ F', 'E♭ C', 'B♭ G', 'F D',
  'C A', 'G E', 'D B', 'A F♯', 'E C♯', 'B G♯', 'F♯ D♯', 'C♯ A♯',
];
const trebleSharps = ['F5♯', 'C5♯', 'G5♯', 'D5♯', 'A4♯', 'E5♯', 'B4♯'];
const trebleFlats = ['B4♭', 'E5♭', 'A4♭', 'D5♭', 'G4♭', 'C5♭', 'F4♭'];

test('15 armaduras na clave de sol e 30 tonalidades relativas', () => {
  assert.equal(keys.length, relatives.length);
  for (const [index, key] of keys.entries()) {
    assert.equal(key.count, index - 7);
    const expected = (key.count > 0 ? trebleSharps : trebleFlats).slice(0, Math.abs(key.count));
    const accidentals = signature(key.count);
    assert.deepEqual(accidentals.map(note => note.letter + note.octave + accidentalNames[note.accidental + 2]), expected);
    assert.equal((staff({ count: key.count }).match(/class="accidental"/g) ?? []).length, expected.length);
    assert.equal([spell(key.major), spell(key.minor)].join(' '), relatives[index]);
    assert.equal(classOf(key.major.midi - key.minor.midi), 3);
    const expectedSignature = new Set(expected.map(note => note.replace(/\d/, '')));
    for (const mode of ['major', 'minor']) {
      const tones = scale(key, mode).slice(0, 7);
      assert.deepEqual(new Set(tones.filter(note => note.accidental).map(spell)), expectedSignature);
    }
  }
});

test('Exercícios de armadura e trechos de Fá maior e Ré menor', () => {
  const random = seededRandom();
  const guidedExcerpts = keySession(0, 0, random).filter(question => question.excerpt);
  assert.deepEqual(guidedExcerpts.map(question => question.groups[0].answer), ['Ré menor', 'Fá maior']);
  for (const { key, excerpt } of guidedExcerpts) {
    assert.deepEqual(signature(key.count).map(spell), ['B♭']);
    assert.ok(excerpt.some(({ note }) => spell(note) === 'B♭'));
  }
  for (const level of [0, 1, 2]) {
    for (let round = 0; round < 16; round++) {
      const questions = keySession(level, round, random);
      assert.equal(questions.length, 8);
      for (const question of questions) {
        const { key, excerpt, groups: [{ answer, choices }] } = question;
        assert.equal(choices.filter(choice => choice === answer).length, 1);
        if (!excerpt) continue;
        assert.ok([key.majorName, key.minorName].includes(answer));
        const mode = answer === key.majorName ? 'major' : 'minor';
        const allowed = new Set(scale(key, mode).map(spell));
        assert.ok(excerpt.every(({ note }) => allowed.has(spell(note))));
        assert.equal(spell(excerpt.at(-1).note), spell(key[mode]));
        assert.equal(excerpt.at(-1).beats, 2);
        assert.equal((melodyStaff({ events: excerpt, count: key.count }).match(/class="note-head/g) ?? []).length, excerpt.length);
      }
    }
  }
});
