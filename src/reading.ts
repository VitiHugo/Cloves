import type { AudioButton, Hero, Icon } from './dom.ts';
import type { Pitch } from './music.ts';
import type { MelodyEvent } from './notation.ts';

interface ReadingOptions {
  main: HTMLElement;
  hero: Hero;
  icon: Icon;
  audioButton: AudioButton;
  redraw: () => void;
  stopSound: () => void;
}
type ReadingSound = { bpm: number; events?: MelodyEvent[] } | { notes: Pitch[]; style: string };
interface NotationOptions {
  count: number;
  stacked?: boolean;
  show?: number;
  cursor?: number;
  wrong?: boolean;
  anchor?: boolean;
  events?: MelodyEvent[];
  metered?: boolean;
}

import { playCorrectBell } from './audio.ts';
import { noteName } from './music.ts';
import { midiLabel } from './midi.ts';
import { melodyStaff, staff } from './notation.ts';
import {
  describeMove, noteChoices, patternTypes, readByAnchor, recognition, recognitionChoices,
  sightDeck, sightPhrase, violinKeys,
} from './patterns.ts';

const stages = [
  ['recognize', 'Reconhecer o padrão'],
  ['anchor', 'Ler pelo desenho'],
  ['sight', 'Tocar à primeira vista'],
];

const asEvents = (notes: Pitch[]) => notes.map(note => ({ note, beats: 1 }));
const spell = (notes: Pitch[]) => notes.map(noteName).join(' · ');

export function createReading({ main, hero, icon, audioButton, redraw, stopSound }: ReadingOptions) {
  let mode = 'recognize';
  let recognizeIndex = 0;
  let selectedPattern: string | null = null;
  let swapNotation = false;
  let anchorIndex = 0;
  let cursor = 1;
  let attempt: { answer: string; wrong: boolean; hint?: string; midi: boolean } | null = null;
  let key = violinKeys[0];
  let bpm = 60;
  let revealed = false;
  const decks = new Map(violinKeys.map(item => [item.count, sightDeck()]));

  function currentSight() {
    return sightPhrase(key, decks.get(key.count)![0]);
  }

  function advanceSight() {
    const deck = decks.get(key.count)!;
    const previous = deck.shift();
    if (!deck.length) decks.set(key.count, sightDeck(Math.random, previous));
    revealed = false;
  }

  function heading(index: number, total: number, title: string, prompt: string) {
    return `<div class="exercise-meta"><span class="exercise-index"><span></span>Exercício ${index + 1} de ${total}</span></div>
      <h2 id="reading-title" tabindex="-1">${title}</h2><p class="exercise-prompt">${prompt}</p>`;
  }

  function notation(notes: Pitch[], options: NotationOptions) {
    const { count, stacked, show, cursor, wrong, anchor, events, metered } = options;
    const drawing = stacked ? staff({ notes, count }) : melodyStaff({ events: events ?? asEvents(notes), count, show, cursor, wrong, anchor, metered });
    return `<figure class="score reading-score">
      <div class="score-caption"><span>Clave de sol</span>${anchor ? `<span class="score-tag"><span>Primeira nota · ${noteName(notes[0])}<span data-midi-octave hidden>${notes[0].octave}</span></span></span>` : ''}</div>
      <div class="staff-wrap${stacked ? ' reading-stacked' : ''}">${drawing}</div>
      ${stacked && show ? `<figcaption class="score-detail"><strong>Grave ao agudo</strong><span>${spell(notes)}</span></figcaption>` : ''}
    </figure>`;
  }

  function choiceButton(label: string, action: string, value: number, index: number | null, status = '', disabled = false) {
    const resultIcon = status === 'is-correct' ? icon('check', 16) : status === 'is-wrong' ? icon('cross', 16) : '';
    return `<button type="button" class="answer ${status}" data-reading-action="${action}" data-value="${value}" ${disabled ? 'disabled' : ''}>
      ${index === null ? '' : `<span class="answer-letter">${String.fromCharCode(65 + index)}</span>`}<span class="answer-text">${label}</span>${resultIcon}</button>`;
  }

  function feedback(title: string, description: string, success: boolean) {
    return `<div class="feedback ${success ? 'feedback-good' : 'feedback-retry'}" id="reading-feedback" tabindex="-1" role="status">
      <div class="feedback-icon">${icon(success ? 'check' : 'bulb', 18)}</div>
      <div><strong>${title}</strong><p>${description}</p></div>
    </div>`;
  }

  function nextButton(action: string, label: string) {
    return `<button type="button" class="button button-primary" data-reading-action="${action}">${label}</button>`;
  }

  function recognizeView() {
    const question = recognition[recognizeIndex];
    const checked = selectedPattern !== null;
    const correct = selectedPattern === question.type.label;
    const stacked = question.stacked !== swapNotation;
    const triad = ['triad', 'first', 'second'].includes(question.type.id);
    const nextText = recognizeIndex === recognition.length - 1 ? 'Recomeçar' : 'Próximo padrão';
    const prompt = recognizeIndex < 3
      ? 'Compare a altura das três notas. O mesmo desenho pode aparecer em diferentes pontos da pauta.'
      : 'Leia do grave ao agudo se as notas estão empilhadas. Nos arpejos e escalas, siga a ordem da esquerda para a direita.';
    return `${heading(recognizeIndex, recognition.length, 'Qual é o desenho?', prompt)}
      <div class="recognition-body">${notation(question.notes, { count: question.key.count, stacked, show: checked ? question.notes.length : 0 })}
      <fieldset class="answers"><legend class="sr-only">Escolha o padrão</legend>
        <div class="answer-grid">${recognitionChoices.map((label, index) => {
          const status = checked && label === question.type.label ? 'is-correct' : checked && label === selectedPattern ? 'is-wrong' : '';
          return choiceButton(label, 'pattern-answer', index, index, status, checked);
        }).join('')}</div></fieldset></div>
      ${checked ? `<div class="recognition-result">${feedback(correct ? 'Você reconheceu o padrão!' : question.type.label, question.type.about, correct)}
        <div class="tool-row"><div class="play-buttons">${audioButton('reading-example', 'Ouvir padrão', 'play', true)}
          ${triad ? `<button type="button" class="button button-secondary" data-reading-action="swap-notation">${icon('reading', 17)}${stacked ? 'Ver em arpejo' : 'Ver empilhado'}</button>` : ''}</div>
          ${nextButton('next-pattern', nextText)}</div></div>` : ''}`;
  }

  function anchorView() {
    const question = readByAnchor[anchorIndex];
    const { notes } = question;
    const complete = cursor === notes.length;
    const title = 'Leia a partir da primeira nota';
    const numbering = `${cursor + 1}ª nota`;
    return `${heading(anchorIndex, readByAnchor.length, title, 'Use a primeira nota como referência. Compare a nota marcada com a anterior e responda seguindo o desenho.')}
      ${notation(notes, { count: question.key.count, show: cursor, anchor: true, cursor, wrong: attempt?.wrong })}
      ${complete ? `<div class="anchor-result">${feedback('Trecho completo!', question.type.about, true)}
        <div class="tool-row"><div class="play-buttons">${audioButton('reading-example', 'Ouvir trecho', 'play', true)}</div>
          ${nextButton('next-anchor', anchorIndex === readByAnchor.length - 1 ? 'Recomeçar' : 'Próximo trecho')}</div></div>`
        : `<div class="anchor-input-bar"><p id="anchor-question">Qual é a ${numbering}?</p>
          <button type="button" class="inline-midi" data-open-midi aria-haspopup="dialog">${icon('midi', 16)}<span data-midi-label>Conectar MIDI</span></button></div>
          <fieldset class="answers note-choices" aria-labelledby="anchor-question">
            <div class="note-grid">${noteChoices(question.key).map((note, i) =>
              choiceButton(note, 'note-answer', i, null, attempt?.wrong && attempt.answer === note ? 'is-wrong' : '')).join('')}</div>
          </fieldset>
          <div id="anchor-status" class="reading-answer-status" role="status">${anchorStatus(notes)}</div>`}`;
  }

  function anchorStatus(notes: Pitch[]) {
    if (!attempt) return '';
    if (!attempt.wrong) return `<strong>${attempt.answer}, certo.</strong> Passe para a próxima nota.`;
    return `<strong>${attempt.midi ? `Você tocou ${attempt.answer}.` : 'Tente de novo.'}</strong> ${attempt.hint ?? describeMove(notes[cursor - 1], notes[cursor])}`;
  }

  function gradeAnchor(answer: string, wrong: boolean, hint?: string, midi = false) {
    attempt = { answer, wrong, hint, midi };
    if (!wrong) {
      cursor++;
      void playCorrectBell();
    }
  }

  function handleMidiNote(midi: number) {
    const { notes } = readByAnchor[anchorIndex];
    if (mode !== 'anchor' || cursor >= notes.length) return false;
    const expected = notes[cursor];
    const wrong = midi !== expected.midi;
    const sameName = (midi - expected.midi) % 12 === 0;
    const hint = wrong && sameName
      ? `A nota está certa, mas em outra oitava. Toque ${midiLabel(expected.midi, expected)} em um registro mais ${midi < expected.midi ? 'agudo' : 'grave'}.`
      : undefined;
    const activeControl = main.contains(document.activeElement) ? document.activeElement : null;
    gradeAnchor(midiLabel(midi, sameName ? expected : undefined), wrong, hint, true);
    redraw();
    const target = cursor === notes.length ? main.querySelector<HTMLElement>('#reading-feedback')
      : activeControl?.hasAttribute('data-open-midi') ? main.querySelector<HTMLElement>('.inline-midi') : null;
    target?.focus({ preventScroll: true });
    if (cursor === notes.length) target?.scrollIntoView({ block: 'nearest' });
    return true;
  }

  function sightView() {
    const events = currentSight();
    const notes = events.map(event => event.note);
    return `<h2 id="reading-title" tabindex="-1">Dois compassos para tocar</h2>
      <p class="exercise-prompt">Observe a armadura e procure os passos e saltos. Toque no seu ritmo ou ligue o metrônomo e comece no próximo clique acentuado.</p>
      <div class="sight-controls">
        <div><label class="field-label" for="reading-key">Tonalidade</label>
          <div class="select-wrap guide-select"><select id="reading-key" data-reading-setting="key">${violinKeys.map(item =>
            `<option value="${item.count}" ${item === key ? 'selected' : ''}>${item.majorName}</option>`).join('')}</select>${icon('chevron', 16)}</div></div>
        <div><label class="field-label" for="reading-tempo">Andamento</label>
          <div class="select-wrap guide-select"><select id="reading-tempo" data-reading-setting="tempo">${[45, 50, 60, 70, 80, 95, 110].map(item =>
            `<option value="${item}" ${item === bpm ? 'selected' : ''}>${item} BPM</option>`).join('')}</select>${icon('chevron', 16)}</div></div>
      </div>
      ${notation(notes, { count: key.count, events, metered: true, show: revealed ? notes.length : 0 })}
      <div class="tool-row sight-tools"><div class="play-buttons">
        ${audioButton('reading-metronome', 'Metrônomo', 'rhythm')}
        ${revealed ? audioButton('reading-example', 'Ouvir referência', 'play', true) : ''}
        <button type="button" class="button button-secondary" data-reading-action="reveal" aria-expanded="${revealed}">${icon('book', 17)}${revealed ? 'Ocultar notas' : 'Conferir leitura'}</button>
        </div>${nextButton('next-sight', 'Novo trecho')}</div>
      ${revealed ? `<p class="inline-tip sight-check"><strong>Confira com o violino.</strong> Compare sua leitura com as notas na pauta e ouça a referência no andamento escolhido.</p>` : ''}`;
  }

  function sidebar() {
    const rules = [
      ['2ª', 'Passo', 'A próxima nota fica na posição vizinha.'],
      ['3ª', 'Salto de terça', 'Da linha para a próxima linha, ou do espaço para o próximo espaço.'],
      ['5ª', 'Salto de quinta', 'Pule uma linha para alcançar a seguinte, ou faça o mesmo entre espaços.'],
    ];
    return `<aside class="sidebar" aria-label="Apoio à leitura">
      <section class="reference-card">
        <span class="reference-icon">${icon('bulb', 22)}</span>
        <h2>Veja passos e saltos</h2>
        <p>Conte as posições na pauta, incluindo a nota de partida e a de chegada.</p>
        <ul class="reference-rules">${rules.map(([size, label, description]) => `
          <li><span class="rule-symbol">${size}</span><span><strong>${label}</strong><small>${description}</small></span></li>`).join('')}</ul>
      </section>
      <section class="card reading-reminder"><h2>${icon('sharp', 19)}A armadura também conta</h2>
        <p>Ré–Fá e Ré–Fá♯ têm o mesmo desenho de terça. O acidente muda a distância sonora.</p>
      </section>
    </aside>`;
  }

  function render() {
    const content = mode === 'sight' ? sightView() : mode === 'anchor' ? anchorView() : recognizeView();
    return `${hero('Leitura por padrões', 'Reconheça as distâncias na pauta para tocar à primeira vista.', false)}
      <nav class="reading-stages" aria-label="Etapas de leitura">${stages.map(([id, title]) =>
        `<button type="button" class="reading-stage${id === mode ? ' active' : ''}" data-reading-action="mode" data-value="${id}" aria-pressed="${id === mode}">${title}</button>`).join('')}</nav>
      <div class="practice-grid"><article class="card exercise reading-exercise" aria-labelledby="reading-title">${content}</article>${sidebar()}</div>`;
  }

  function handleClick(button: HTMLButtonElement) {
    const { readingAction: action, value } = button.dataset;
    if (!action || (action === 'mode' && !value)) return;
    let focus = '#reading-title';
    switch (action) {
      case 'mode':
        if (mode === value) return;
        stopSound();
        mode = value!;
        focus = `[data-reading-action="mode"][data-value="${value}"]`;
        break;
      case 'pattern-answer':
        if (selectedPattern !== null) return;
        selectedPattern = recognitionChoices[Number(value)];
        if (selectedPattern === recognition[recognizeIndex].type.label) void playCorrectBell();
        focus = '#reading-feedback';
        break;
      case 'swap-notation':
        stopSound();
        swapNotation = !swapNotation;
        focus = '[data-reading-action="swap-notation"]';
        break;
      case 'next-pattern':
        stopSound();
        recognizeIndex = (recognizeIndex + 1) % recognition.length;
        selectedPattern = null;
        swapNotation = false;
        break;
      case 'note-answer': {
        const question = readByAnchor[anchorIndex];
        const answer = noteChoices(question.key)[Number(value)];
        if (cursor >= question.notes.length) return;
        gradeAnchor(answer, answer !== noteName(question.notes[cursor]));
        focus = cursor === question.notes.length ? '#reading-feedback'
          : `[data-reading-action="note-answer"][data-value="${value}"]`;
        break;
      }
      case 'next-anchor':
        stopSound();
        anchorIndex = (anchorIndex + 1) % readByAnchor.length;
        cursor = 1;
        attempt = null;
        break;
      case 'reveal':
        if (revealed) stopSound();
        revealed = !revealed;
        focus = '[data-reading-action="reveal"]';
        break;
      case 'next-sight':
        stopSound();
        advanceSight();
        break;
    }
    redraw();
    const target = main.querySelector<HTMLElement>(focus);
    target?.focus({ preventScroll: true });
    if (focus === '#reading-title' || focus === '#reading-feedback') target?.scrollIntoView({ block: 'nearest' });
  }

  function handleChange(field: HTMLSelectElement) {
    if (!field.dataset.readingSetting) return;
    stopSound();
    if (field.dataset.readingSetting === 'key') {
      key = violinKeys.find(item => item.count === Number(field.value)) ?? key;
      revealed = false;
    } else bpm = Number(field.value);
    redraw();
    main.querySelector<HTMLElement>('#' + field.id)?.focus({ preventScroll: true });
  }

  function sound(id: string): ReadingSound {
    if (mode === 'sight') return id === 'reading-metronome' ? { bpm } : { events: currentSight(), bpm };
    const question = mode === 'anchor' ? readByAnchor[anchorIndex] : recognition[recognizeIndex];
    const style = mode === 'recognize' && question.stacked !== swapNotation ? 'chord' : 'arpeggio';
    return { notes: question.notes, style };
  }

  return { render, handleClick, handleChange, handleMidiNote, sound };
}
