import { createCifras } from './cifras.ts';
import { element } from './dom.ts';
import type { Pitch, InversionQuestion, KeyQuestion, ScaleMode } from './music.ts';

type Exercise = InversionQuestion | KeyQuestion;
interface Session {
  questions: Exercise[];
  round: number;
  index: number;
  correct: number;
  answered: number;
  selected: Record<number, number | undefined>;
  result: boolean | null;
  tip: boolean;
  bass: boolean;
}

import {
  dMinor, keyExplanation, keyHint, keys, keySession, inversionSession, levels, noteName,
  positions, ranks, scale, sessionLength, signatureCount, voiceChord,
} from './music.ts';
import { melodyStaff, staff } from './notation.ts';
import { Player, playCorrectBell } from './audio.ts';
import { createHarmony } from './harmony-view.ts';
import { createReading } from './reading.ts';
import { createMidi } from './midi.ts';

const main = element(document, '#main');
const nav = element(document, '#nav');
const navToggle = element(document, '#nav-toggle');
const navigation = element(document, '.navigation');
const audioStatus = element(document, '#audio-status');
const midiNotice = element(document, '#midi-notice');
const midiIndicator = element(document, '#midi-indicator');
const player = new Player();
const sections = {
  inversoes: { label: 'Inversões', icon: 'music' },
  armaduras: { label: 'Armaduras', icon: 'sharp' },
  leitura: { label: 'Leitura', icon: 'reading' },
  harmonia: { label: 'Funções harmônicas', icon: 'music' },
  cifras: { label: 'Cifras no pulso', icon: 'rhythm' },
  guia: { label: 'Guia rápido', icon: 'book' },
};
const levelDescriptions = [
  'Acordes familiares, baixo em destaque e armaduras com poucos sinais.',
  'Mais acordes e armaduras, com o destaque do baixo à sua escolha.',
  'Identifique também a tríade, com vozes abertas e armaduras de até sete sinais.',
];

let level = 0;
try {
  const savedLevel = Number(localStorage.getItem('clave-level'));
  if (Number.isInteger(savedLevel) && savedLevel >= 0 && savedLevel < levels.length) level = savedLevel;
} catch { /* The difficulty works in memory when storage is unavailable. */ }

let page = sectionFromHash();
let guideKey = keys[6];
let activeSound = '';
let soundRequest = 0;
let soundTimeout: number | undefined;
let midiPulse: Animation | undefined;
const sessions = new Map<string, Session>();
const reading = createReading({ main, hero, icon, audioButton, redraw: render, stopSound });
const harmony = createHarmony({ main, audioButton, redraw: render, stopSound, midiConnected: () => midi.connected() });
const cifras = createCifras({ main, icon, midiConnected: () => midi.connected() });
const midi: ReturnType<typeof createMidi> = createMidi({
  dialog: element<HTMLDialogElement>(document, '#midi-dialog'),
  onNote: note => page === 'leitura' && reading.handleMidiNote(note),
  onStroke: stroke => page === 'harmonia' ? harmony.handleStroke(stroke) : page === 'cifras' && cifras.handleStroke(stroke),
  onActivity: flashMidiIndicator,
  onChange: message => {
    midiNotice.textContent = message;
    if (page === 'cifras') cifras.syncMidi();
    if (page === 'harmonia') harmony.syncMidi();
    updateMidiControls();
  },
});

function icon(name: string, size = 20) {
  const paths: Record<string, string> = {
    midi: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14m6-14v14M7 5v7m10-7v7"/>',
    reading: '<path d="M3 5h18M3 10h18M3 15h18M3 20h18M14 15V6" /><ellipse cx="11" cy="15" rx="3" ry="2" fill="currentColor"/>',
    rhythm: '<path d="M12 4 5 21h14L12 4Zm-1 12 6-9" />',
    music: '<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="18" cy="16" rx="3" ry="2"/>',
    sharp: '<path d="M10 3 7 21M17 3l-3 18M4 10l16-3M3 17l16-3"/>',
    book: '<path d="M12 7a5 5 0 0 0-5-4H3v15h4a5 5 0 0 1 5 3 5 5 0 0 1 5-3h4V3h-4a5 5 0 0 0-5 4Zm0 0v14"/>',
    sliders: '<path d="M4 7h7m4 0h5M4 17h3m4 0h9"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    volume: '<path d="M11 5 6 9H3v6h3l5 4V5Zm4 4a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
    play: '<path d="m8 5 12 7-12 7V5Z" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
    arpeggio: '<path d="M4 16v4m5-7v7m5-12v12m5-16v16"/>',
    bass: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="15" r="2.5" fill="currentColor" stroke="none"/>',
    bulb: '<path d="M9 18h6m-5 3h4m-5-6v-1a6 6 0 1 1 6 0v1M12 2v1M2 9h2m16 0h2"/>',
    stats: '<path d="M4 19h16M7 15v-3m5 3V8m5 7V4"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    cross: '<path d="m6 6 12 12M18 6 6 18"/>',
    repeat: '<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>',
  };
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

function sectionFromHash(): keyof typeof sections {
  const candidate = location.hash.slice(1);
  return Object.hasOwn(sections, candidate) ? candidate as keyof typeof sections : 'inversoes';
}

function session() {
  const id = page + level;
  if (!sessions.has(id)) sessions.set(id, newSession());
  return sessions.get(id)!;
}

function newSession(round = 0): Session {
  const questions = page === 'armaduras' ? keySession(level, round) : inversionSession(level, round);
  return { questions, round, index: 0, correct: 0, answered: 0, selected: {}, result: null, tip: false, bass: level === 0 };
}

function renderNav() {
  const links = Object.entries(sections).map(([id, section]) => `
    <a href="#${id}" class="nav-link${page === id ? ' active' : ''}" ${page === id ? 'aria-current="page"' : ''}>${icon(section.icon, 17)}${section.label}</a>
  `).join('');
  nav.innerHTML = `${links}<button type="button" class="nav-link nav-midi" data-open-midi aria-haspopup="dialog">
    ${icon('midi', 17)}<span data-midi-label>Conectar MIDI</span></button>`;
  updateMidiControls();
}

function updateMidiControls() {
  const ready = midi.connected();
  midiIndicator.classList.toggle('is-connected', ready);
  midiIndicator.title = ready ? 'MIDI conectado' : 'MIDI desconectado';
  if (!ready) midiPulse?.cancel();
  for (const label of document.querySelectorAll('[data-midi-label]')) {
    label.textContent = ready ? 'MIDI conectado' : 'Conectar MIDI';
    const trigger = label.closest('button');
    trigger?.classList.toggle('midi-ready', ready);
    trigger?.setAttribute('aria-label', ready ? 'Configurar MIDI. Instrumento conectado' : 'Conectar MIDI');
  }
  for (const octave of main.querySelectorAll<HTMLElement>('[data-midi-octave]')) octave.hidden = !ready;
}

function flashMidiIndicator() {
  midiPulse?.cancel();
  midiPulse = midiIndicator.animate([
    { backgroundColor: 'var(--purple)', borderColor: 'var(--purple-dark)', boxShadow: '0 0 0 3px #a181ef52' },
    { backgroundColor: 'var(--midi-ready-fill)', borderColor: 'var(--midi-ready-outline)', boxShadow: '0 0 0 0 #a181ef00' },
  ], { duration: 170, easing: 'ease-out' });
}

function openMidi(button: HTMLElement) {
  const fromNav = nav.contains(button);
  if (fromNav) {
    navToggle.focus({ preventScroll: true });
    setNavigationOpen(false);
  }
  stopSound();
  if (page === 'cifras') cifras.pause();
  if (page === 'harmonia') harmony.cancelMidi();
  midi.open(fromNav ? navToggle : button);
}

function setNavigationOpen(open: boolean) {
  nav.hidden = !open;
  navToggle.setAttribute('aria-expanded', String(open));
}

navToggle.addEventListener('click', () => setNavigationOpen(nav.hidden));

nav.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const midiButton = event.target.closest<HTMLElement>('[data-open-midi]');
  if (midiButton) {
    openMidi(midiButton);
    return;
  }
  if (!event.target.closest('a') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  navToggle.focus({ preventScroll: true });
  setNavigationOpen(false);
});

navigation.addEventListener('focusout', event => {
  if (!nav.hidden && event.relatedTarget instanceof Node && !navigation.contains(event.relatedTarget)) setNavigationOpen(false);
});

document.addEventListener('pointerdown', event => {
  if (!nav.hidden && event.target instanceof Node && !navigation.contains(event.target)) setNavigationOpen(false);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !nav.hidden) {
    navToggle.focus({ preventScroll: true });
    setNavigationOpen(false);
  }
});

element(document, '.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});

function difficulty() {
  return `<div class="difficulty">
    <span class="setting-icon">${icon('sliders', 21)}</span>
    <div><label for="level">Dificuldade</label>
    <div class="select-wrap"><select id="level" aria-describedby="level-description">${levels.map((item, index) =>
      `<option value="${index}" ${level === index ? 'selected' : ''}>${item}</option>`).join('')}</select>${icon('chevron', 15)}</div>
    </div><span id="level-description" class="sr-only">${levelDescriptions[level]}</span>
  </div>`;
}

function hero(title: string, description: string, settings = true) {
  return `<div class="hero"><div><h1>${title}</h1><p>${description}</p></div>${settings ? difficulty() : ''}</div>`;
}

function audioButton(id: string, label: string, symbol = 'volume', primary = false) {
  const playing = activeSound === id;
  return `<button type="button" class="button ${primary ? 'button-primary' : 'button-secondary'} sound-button"
    data-play="${id}" data-label="${label}" data-icon="${symbol}" aria-pressed="${playing}">
    ${icon(playing ? 'stop' : symbol, 18)}<span>${playing ? 'Parar' : label}</span></button>`;
}

function keyboardNotes(notes: Pitch[]) {
  return notes.map(noteName).join(' · ');
}

function exerciseDrawing(question: Exercise, state: Session) {
  const keyMode = 'key' in question;
  const shown = !keyMode && (state.bass || state.result !== null);
  const field = keyMode && question.excerpt
    ? melodyStaff({ events: question.excerpt, count: question.key.count, cursor: state.result === null ? -1 : question.excerpt.length - 1 })
    : staff(keyMode ? { count: question.key.count } : { notes: question.notes, highlight: shown });
  return `<figure class="score">
    <div class="score-caption"><span>Clave de sol</span>${keyMode && (state.result !== null || level === 0)
      ? `<span class="score-tag">${signatureCount(question.key.count)}</span>`
      : shown ? '<span class="score-tag"><i></i>Baixo em destaque</span>' : ''}</div>
    <div class="staff-wrap">${field}</div>
    ${state.result !== null && !keyMode ? `<figcaption class="score-detail"><strong>Grave ao agudo</strong><span>${keyboardNotes(question.notes)}</span></figcaption>` : ''}
  </figure>`;
}

function toolsRow(question: Exercise, state: Session) {
  const keyMode = 'key' in question;
  return `<div class="tool-row">${keyMode ? (question.excerpt ? audioButton('key-excerpt', 'Ouvir trecho') : '') : `<div class="play-buttons">
    ${audioButton('chord', 'Ouvir acorde', 'play', true)}
    ${audioButton('arpeggio', 'Ouvir em arpejo', 'arpeggio')}
    </div><button type="button" class="button button-quiet" data-action="bass" aria-pressed="${state.bass || state.result !== null}" ${state.result !== null ? 'disabled' : ''}>
      ${icon('bass', 18)}<span>${state.bass || state.result !== null ? 'Ocultar baixo' : 'Destacar baixo'}</span></button>`}
    ${keyMode && state.result === null ? `<button type="button" class="button button-quiet" data-action="hint" aria-expanded="${state.tip}">${icon('bulb', 18)}${state.tip ? 'Fechar dica' : 'Ver dica'}</button>` : ''}
  </div>`;
}

function choices(question: Exercise, state: Session) {
  return question.groups.map((group, groupIndex) => `<fieldset class="answers">
    <legend class="${question.groups.length === 1 ? 'sr-only' : ''}">${group.title || 'Escolha sua resposta'}</legend>
    <div class="answer-grid ${group.choices.length === 3 ? 'answer-grid-three' : ''}">
      ${group.choices.map((choice, index) => {
        const selected = state.selected[groupIndex] === index;
        const checked = state.result !== null;
        let status = '';
        let glyph = '';
        if (checked && choice === group.answer) {
          status = ' is-correct';
          glyph = icon('check', 16);
        } else if (checked && selected) {
          status = ' is-wrong';
          glyph = icon('cross', 16);
        } else if (selected) status = ' is-selected';
        return `<button type="button" class="answer${status}" data-choice="${groupIndex}:${index}" aria-pressed="${selected}" ${checked ? 'disabled' : ''}>
          <span class="answer-letter">${String.fromCharCode(65 + index)}</span><span class="answer-text">${choice}</span>${glyph}</button>`;
      }).join('')}
    </div></fieldset>`).join('');
}

function feedback(question: Exercise, state: Session) {
  if (state.result === null) return '';
  const keyMode = 'key' in question;
  const lowest = keyMode ? '' : noteName(question.notes[0]);
  const explanation = keyMode
    ? `${keyExplanation(question.key)} ${question.context || ''}`
    : `O acorde é ${question.chord.label} (${question.chord.symbol}). ${lowest} é a ${ranks[question.position]} do acorde e está no baixo. Isso indica ${positions[question.position].toLocaleLowerCase('pt-BR')}.`;
  return `<div class="exercise-result"><div class="feedback ${state.result ? 'feedback-good' : 'feedback-retry'}" id="feedback" tabindex="-1" role="status">
    <div class="feedback-icon">${icon(state.result ? 'check' : 'bulb', 18)}</div>
    <div><strong>${state.result ? 'Resposta correta!' : 'Resposta correta: ' + question.groups.map(group => group.answer).join(' · ')}</strong>
    <p>${explanation}</p></div>
  </div>
  <div class="exercise-end"><button type="button" class="button button-primary" data-action="next">${state.answered === sessionLength ? 'Ver resultado' : 'Próximo exercício'}</button></div></div>`;
}

function exercise(state: Session) {
  if (state.index === sessionLength) return summary(state);
  const question = state.questions[state.index];
  const keyMode = 'key' in question;
  const advanced = level === 2;
  const title = keyMode ? question.title : advanced ? 'Que acorde está na pauta?' : 'Em que posição está o acorde?';
  const prompt = keyMode ? question.prompt : advanced
    ? 'Identifique a tríade e use a nota mais grave para classificar sua posição.'
    : `Observe a nota mais grave de ${question.chord.label} (${question.chord.symbol}).`;
  const scoreAndTools = `${exerciseDrawing(question, state)}${toolsRow(question, state)}
    ${keyMode && state.tip && state.result === null ? `<p class="inline-tip">${keyHint(question.key)}</p>` : ''}`;
  const responses = choices(question, state);
  const body = advanced && !keyMode
    ? `<div class="advanced-exercise-body"><div>${scoreAndTools}</div><div>${responses}</div></div>`
    : scoreAndTools + responses;
  return `<article class="card exercise" aria-labelledby="exercise-title">
    <div class="exercise-meta">
      <span class="exercise-index"><span></span>Exercício ${state.index + 1} de ${sessionLength}</span>
      <div class="segments" aria-label="${state.answered} exercícios concluídos de ${sessionLength}">${Array.from({ length: sessionLength }, (_, index) =>
        `<span class="${index < state.answered ? 'complete' : index === state.index ? 'current' : ''}"></span>`).join('')}</div>
    </div>
    <h2 id="exercise-title" tabindex="-1">${title}</h2>
    <p class="exercise-prompt">${prompt}</p>
    ${body}
    ${feedback(question, state)}
  </article>`;
}

function summary(state: Session) {
  return `<article class="card exercise summary">
    <span class="summary-icon">${icon('check', 30)}</span>
    <h2 id="exercise-title" tabindex="-1">Sessão concluída</h2>
    <p>Você acertou <strong>${state.correct} de ${sessionLength}</strong> exercícios no nível ${levels[level]}.</p>
    <button type="button" class="button button-primary" data-action="restart">${icon('repeat', 18)}Nova sessão</button>
  </article>`;
}

function sidebar(state: Session) {
  const keyMode = page === 'armaduras';
  const rules = keyMode
    ? [['♯', 'Último sustenido', 'Suba um semitom para achar a tônica maior.'], ['♭', 'Penúltimo bemol', 'Indica a tônica maior a partir de dois bemóis.'], ['3', 'Relativa menor', 'Começa três semitons abaixo da tônica maior.']]
    : [['1', 'Fundamental no baixo', 'Posição fundamental'], ['3', 'Terça no baixo', '1ª inversão'], ['5', 'Quinta no baixo', '2ª inversão']];
  return `<aside class="sidebar" aria-label="Apoio à prática">
    <section class="reference-card">
      <span class="reference-icon">${icon(keyMode ? 'sharp' : 'bulb', 22)}</span>
      <h2>${keyMode ? 'Leia a armadura' : 'Comece pelo baixo'}</h2>
      <p>${keyMode ? 'As relativas compartilham os mesmos sustenidos ou bemóis.' : 'A nota mais grave define a posição do acorde.'}</p>
      <ul class="reference-rules">${rules.map(([symbol, label, explanation]) => `
        <li><span class="rule-symbol">${symbol}</span><span><strong>${label}</strong><small>${explanation}</small></span></li>
      `).join('')}</ul>
      <a class="reference-link" href="#guia">${icon('book', 17)}${keyMode ? 'Ver exemplos de relativas' : 'Comparar as inversões de Ré menor'}</a>
    </section>
    <section class="card stats">
      <h2>${icon('stats', 19)}Nesta sessão</h2>
      <div class="stats-values"><div><strong>${state.correct}</strong><span>Acertos</span></div>
      <div><strong>${state.answered}<small> / ${sessionLength}</small></strong><span>Respondidos</span></div></div>
    </section>
  </aside>`;
}

function guide() {
  return `${hero('Guia rápido', 'Compare as posições de Ré menor e ouça o que muda entre duas tonalidades relativas.', false)}
    <section class="guide-section" aria-labelledby="guide-inversions">
      <h2 id="guide-inversions">As três posições de Ré menor</h2>
      <p>As três posições usam Ré, Fá e Lá. Leia cada pauta de baixo para cima. O nome da posição vem da nota destacada.</p>
      <div class="comparison">${positions.map((position, index) => {
        const notes = voiceChord(dMinor, index);
        return `<article class="card comparison-card"><h3>${position}</h3>
          <p><strong>${noteName(notes[0])} no baixo</strong> · ${ranks[index]} do acorde</p>
          <figure class="score comparison-score"><div class="staff-wrap">${staff({ notes, highlight: true, compact: true })}</div>
          <figcaption class="score-detail">${keyboardNotes(notes)}</figcaption></figure>
          ${audioButton('example-' + index, 'Ouvir acorde', 'play', true)}
        </article>`;
      }).join('')}</div>
    </section>
    <section class="card relative-card" aria-labelledby="guide-keys">
      <div class="relative-header"><h2 id="guide-keys">Maior e menor relativas</h2>
      <p>Duas tonalidades relativas têm a mesma armadura e tônicas diferentes. Em uma peça, escute onde a melodia e a harmonia repousam para reconhecer a tônica.</p></div>
      <div class="relative-grid"><div>
        <label class="field-label" for="guide-key">Escolha uma dupla</label>
        <div class="select-wrap guide-select"><select id="guide-key">${keys.map(key =>
          `<option value="${key.count}" ${key === guideKey ? 'selected' : ''}>${key.majorName} / ${key.minorName}</option>`).join('')}</select>${icon('chevron', 16)}</div>
        <figure class="score relative-score"><div class="score-caption"><span>Clave de sol</span><span class="score-tag">${signatureCount(guideKey.count)}</span></div>
          <div class="staff-wrap">${staff({ count: guideKey.count })}</div></figure>
        </div><div class="relative-audio">
        <p>${keyExplanation(guideKey)}</p>
        <div><h3>${guideKey.majorName}</h3><p class="scale-notes">${keyboardNotes(scale(guideKey, 'major'))}</p>
          ${audioButton('scale-major', 'Ouvir escala maior', 'play', true)}</div>
        <div><h3>${guideKey.minorName} natural</h3><p class="scale-notes">${keyboardNotes(scale(guideKey, 'minor'))}</p>
          ${audioButton('scale-minor', 'Ouvir escala menor', 'play', true)}</div>
        </div></div>
      <div class="guide-tip">${icon('bulb', 20)}<p>Em Fá maior e Ré menor, a armadura tem Si♭. Em Ré menor harmônica, o Dó♯ aparece junto à nota. A armadura de Ré menor continua com Si♭.</p></div>
      </section>`;
}

function render() {
  if (page === 'harmonia') {
    main.innerHTML = harmony.render();
    updateMidiControls();
    return;
  }
  if (page === 'cifras') {
    cifras.mount();
    updateMidiControls();
    return;
  }
  if (page === 'leitura') {
    main.innerHTML = reading.render();
    updateMidiControls();
    return;
  }
  if (page === 'guia') {
    main.innerHTML = guide();
    return;
  }
  const keyMode = page === 'armaduras';
  const state = session();
  const heading = keyMode
    ? hero('Armaduras de clave', 'Leia os acidentes da armadura e reconheça cada tonalidade relativa.')
    : hero('Acordes e inversões', 'Leia a pauta, encontre a nota mais grave e treine seu ouvido.');
  main.innerHTML = `${heading}<div class="practice-grid">${exercise(state)}${sidebar(state)}</div>`;
}

function updateSoundButtons() {
  for (const button of main.querySelectorAll<HTMLButtonElement>('[data-play]')) {
    const playing = button.dataset.play === activeSound;
    button.setAttribute('aria-pressed', String(playing));
    button.innerHTML = `${icon(playing ? 'stop' : button.dataset.icon ?? 'volume', 18)}<span>${playing ? 'Parar' : button.dataset.label}</span>`;
  }
}

function stopSound() {
  soundRequest++;
  window.clearTimeout(soundTimeout);
  player.stop();
  audioStatus.textContent = '';
  activeSound = '';
  updateSoundButtons();
}

async function playSound(id: string) {
  if (id === activeSound) {
    stopSound();
    return;
  }
  stopSound();
  const request = soundRequest;
  let notes: Pitch[] = [];
  let style = 'chord';
  let keyExcerpt: KeyQuestion['excerpt'];
  const harmonySound = page === 'harmonia' && id.startsWith('harmony-') ? harmony.sound(id) : undefined;
  const readingSound = page === 'leitura' ? reading.sound(id) : null;
  if (readingSound && 'notes' in readingSound) ({ notes, style } = readingSound);
  else if (!readingSound && !harmonySound) {
    if (id.startsWith('example-')) notes = voiceChord(dMinor, Number(id.at(-1)));
    else if (id.startsWith('scale-')) {
      notes = scale(guideKey, id.slice(6) as ScaleMode);
      style = 'scale';
    } else {
      const state = session();
      const question = state.questions[state.index];
      if (!question) return;
      if (id === 'key-excerpt' && 'key' in question && question.excerpt) keyExcerpt = question.excerpt;
      else if ('notes' in question) {
        notes = question.notes;
        style = id;
      } else return;
    }
  }
  try {
    activeSound = id;
    updateSoundButtons();
    let time;
    if (readingSound && 'bpm' in readingSound) time = readingSound.events
      ? await player.playPhrase(readingSound.events, readingSound.bpm) : await player.metronome(readingSound.bpm);
    else if (harmonySound) time = await player.playChords(harmonySound);
    else if (keyExcerpt) time = await player.playPhrase(keyExcerpt, 90);
    else time = await player.play(notes, style);
    if (request !== soundRequest) return;
    audioStatus.textContent = id === 'reading-metronome' ? 'Metrônomo ligado.' : 'Reproduzindo áudio.';
    if (Number.isFinite(time)) soundTimeout = window.setTimeout(stopSound, time);
  } catch {
    if (request !== soundRequest) return;
    stopSound();
    audioStatus.textContent = 'O áudio não iniciou. Confira a saída de som e tente novamente.';
  }
}

function choose(button: HTMLButtonElement) {
  const state = session();
  if (state.result !== null) return;
  const [groupIndex, index] = button.dataset.choice!.split(':').map(Number);
  state.selected[groupIndex] = index;
  const groups = state.questions[state.index].groups;
  if (groups.every((_, group) => state.selected[group] !== undefined)) {
    state.result = groups.every((group, position) => group.choices[state.selected[position]!] === group.answer);
    state.answered++;
    if (state.result) {
      state.correct++;
      void playCorrectBell();
    }
  }
  render();
  if (state.result !== null) {
    const result = element(document, '#feedback');
    result.focus({ preventScroll: true });
    result.scrollIntoView({ block: 'nearest' });
  }
  else element(main, `[data-choice="${groupIndex}:${index}"]`).focus({ preventScroll: true });
}

main.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.hasAttribute('data-open-midi')) {
    openMidi(button);
    return;
  }
  if (button.dataset.play) {
    void playSound(button.dataset.play);
    return;
  }
  if (page === 'cifras') {
    cifras.handleClick(button, event.timeStamp);
    updateMidiControls();
    return;
  }
  if (page === 'harmonia') {
    harmony.handleClick(button);
    return;
  }
  if (page === 'leitura') {
    reading.handleClick(button);
    return;
  }
  if (button.dataset.choice) {
    choose(button);
    return;
  }
  if (!button.dataset.action) return;
  const state = session();
  switch (button.dataset.action) {
    case 'bass':
      state.bass = !state.bass;
      render();
      element(main, '[data-action="bass"]').focus({ preventScroll: true });
      break;
    case 'hint':
      state.tip = !state.tip;
      render();
      element(main, '[data-action="hint"]').focus({ preventScroll: true });
      break;
    case 'next':
      if (state.result === null) return;
      stopSound();
      state.index++;
      state.result = null;
      state.selected = {};
      state.tip = false;
      render();
      element(document, '#exercise-title').focus();
      break;
    case 'restart':
      sessions.set(page + level, newSession(state.round + 1));
      render();
      element(document, '#exercise-title').focus();
      break;
  }
});

main.addEventListener('change', event => {
  if (!(event.target instanceof HTMLSelectElement)) return;
  if (page === 'cifras') {
    cifras.handleChange(event.target);
    updateMidiControls();
    return;
  }
  if (page === 'leitura') {
    reading.handleChange(event.target);
    return;
  }
  if (event.target.id === 'level') {
    level = Number(event.target.value);
    try { localStorage.setItem('clave-level', String(level)); } catch { /* Memory remains available. */ }
  } else if (event.target.id === 'guide-key') {
    guideKey = keys.find(key => key.count === Number((event.target as HTMLSelectElement).value)) ?? guideKey;
  } else return;

  stopSound();
  render();
  document.getElementById(event.target.id)?.focus({ preventScroll: true });
});

window.addEventListener('hashchange', () => {
  setNavigationOpen(false);
  const nextPage = sectionFromHash();
  if (nextPage === page) return;
  if (page === 'cifras') cifras.leave();
  if (page === 'harmonia') harmony.cancelMidi();
  stopSound();
  page = nextPage;
  renderNav();
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
});

renderNav();
render();
