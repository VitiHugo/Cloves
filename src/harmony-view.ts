import { playCorrectBell } from './audio.ts';
import { staff } from './notation.ts';
import type { MidiStroke } from './midi.ts';
import {
  guidedQuestion, harmonyChord, harmonyMatches, harmonyRound, phaseGoal, phases, questionsPerPhase, roundReminder, transposeOptions,
} from './harmony.ts';
import type { HarmonyChord, Phase } from './harmony.ts';
import type { Key } from './music.ts';

interface HarmonyOptions {
  main: HTMLElement;
  audioButton: (id: string, label: string) => string;
  redraw: () => void;
  stopSound: () => void;
  midiConnected: () => boolean;
}

const storageKey = 'cloves-harmony-progress';
const previousStorageKey = 'clovis-harmony-progress';
type Screen = 'example' | 'round' | 'summary';

export function createHarmony({ main, audioButton, redraw, stopSound, midiConnected }: HarmonyOptions) {
  let phase: Phase = 0;
  let previous = phases.map(() => '');
  let best = phases.map<number | null>(() => null);
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(previousStorageKey) ?? '{}');
    if (Number.isInteger(data.phase) && phases[data.phase]) phase = data.phase;
    if (Array.isArray(data.previous)) previous = previous.map((_, i) => typeof data.previous[i] === 'string' ? data.previous[i] : '');
    if (Array.isArray(data.best)) best = best.map((_, i) =>
      Number.isInteger(data.best[i]) && data.best[i] >= 0 && data.best[i] <= questionsPerPhase ? data.best[i] : null);
  } catch { /* Progress is available in memory when storage is disabled. */ }
  let screen: Screen = 'example';
  let example = guidedQuestion(phase);
  let round: ReturnType<typeof harmonyRound> = [];
  let index = 0;
  let score = 0;
  let answer: number | null = null;
  let usedWrongChord = false;
  let slot = 0;
  let slotOptions: ReturnType<typeof transposeOptions> = [];
  let slotMessage = '';
  let useMidi = false;
  let heldNotes = false;
  let releaseRequired = false;
  let midiTimer: ReturnType<typeof setTimeout> | undefined;

  const current = () => screen === 'example' ? example : round[index];
  const finished = () => answer !== null;
  const requiresGroup = () => screen === 'round' && !finished() && Boolean(current().sequence);
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ phase, best, previous }));
      localStorage.removeItem(previousStorageKey);
    } catch { /* The current session can continue. */ }
  }

  function cancelMidi() {
    clearTimeout(midiTimer);
    releaseRequired = heldNotes;
  }

  function resetAnswer() {
    answer = null;
    slot = 0;
    slotMessage = '';
    usedWrongChord = false;
    cancelMidi();
    updateSlotOptions();
  }

  function updateSlotOptions() {
    const { target, sequence } = current();
    slotOptions = target && sequence?.[slot] ? transposeOptions(target, sequence[slot], Math.random) : [];
  }

  function move() {
    stopSound();
    redraw();
    main.querySelector<HTMLElement>('#harmony-step-title')?.focus({ preventScroll: true });
  }

  function begin() {
    round = harmonyRound(phase, Math.random, previous[phase]);
    previous[phase] = roundReminder(round);
    save();
    screen = 'round';
    score = 0;
    index = 0;
    resetAnswer();
    move();
  }

  function selectPhase(next: Phase) {
    phase = next;
    screen = 'example';
    example = guidedQuestion(phase);
    resetAnswer();
    save();
    move();
  }

  function nextQuestion() {
    if (!finished()) return;
    if (index + 1 === questionsPerPhase) {
      best[phase] = Math.max(best[phase] ?? 0, score);
      save();
      screen = 'summary';
      cancelMidi();
    } else {
      index++;
      resetAnswer();
    }
    move();
  }

  function notesMarkup(chords: HarmonyChord[], key: Key, { focus = -1, hidden = -1, answerSlot = -1, reveal = true } = {}) {
    return `<div class="harmony-staves">${chords.map((chord, i) => {
      const concealed = hidden === i || (answerSlot >= 0 && i >= answerSlot);
      return `<div class="score harmony-stave${i === focus ? ' harmony-focus' : ''}"${i === focus ? ' role="group" aria-label="Acorde em destaque"' : ''}>
        ${concealed
          ? '<div class="harmony-blank" aria-label="Acorde a completar">?</div>'
          : staff({ count: key.count, notes: chord.notes, compact: true })}
        <div class="harmony-chord-label">${answerSlot >= 0 || reveal ? chord.numeral : ''}${!concealed ? `<strong>${chord.symbol}</strong>` : ''}</div>
      </div>`;
    }).join('')}</div>`;
  }

  function clips() {
    const question = current();
    const revealed = screen === 'example' || finished();
    const primary = question.phrases[0];
    if (phase === 0) {
      return `<div class="harmony-listening">${question.phrases.map((phrase, index) => {
        const name = question.phrases.length === 1 ? 'trecho' : 'trecho ' + (index === 0 ? 'A' : 'B');
        const hideKey = question.listening === 'tonic' && !revealed;
        return `<section>
          ${audioButton('harmony-' + index, 'Ouvir ' + name)}
          ${revealed && question.listening === 'tonic' ? audioButton('harmony-resolve', 'Ouvir com a resolução') : ''}
          ${revealed && question.listening && question.listening !== 'tonic' ? audioButton('harmony-end-' + index, 'Reouvir o final do ' + name) : ''}
          ${revealed ? notesMarkup(phrase, question.key) : hideKey ? '' : `<details><summary>Ver pauta do ${name}</summary>${notesMarkup(phrase, question.key, { reveal: false })}</details>`}
        </section>`;
      }).join('')}</div>`;
    }
    if (phase === 1 && question.bassOnly && !revealed) {
      return `<section class="harmony-phrase harmony-bass-task">
        <p>Ouça somente as notas mais graves e perceba se elas repousam, preparam ou criam tensão.</p>
        ${audioButton('harmony-0', 'Ouvir a linha do baixo')}
      </section>`;
    }
    if (phase === 3) {
      if (question.answerMode === 'progression') {
        return question.phrases.map((phrase, index) => `<section class="harmony-phrase">
          <h3>Frase ${String.fromCharCode(65 + index)}</h3>
          ${audioButton('harmony-' + index, 'Ouvir frase ' + String.fromCharCode(65 + index))}
          ${notesMarkup(phrase, question.key, { focus: 1, reveal: revealed })}
        </section>`).join('');
      }
      if (!revealed) return notesMarkup(primary, question.key, { hidden: 1, reveal: false });
      return question.phrases.map((phrase, index) => `<section class="harmony-phrase">
        ${audioButton('harmony-' + index, 'Ouvir com ' + phrase[1].symbol)}
        ${notesMarkup(phrase, question.key, { focus: 1 })}
        </section>`).join('');
    }
    return `<section class="harmony-phrase">
      ${audioButton('harmony-0', question.target ? 'Ouvir em ' + question.key.majorName : 'Ouvir sequência')}
      ${notesMarkup(primary, question.key, { focus: question.focus, reveal: revealed || Boolean(question.target) })}
    </section>`;
  }

  function choices() {
    const question = current();
    const isSequence = Boolean(question.target);
    const options = isSequence ? slotOptions : question.options;
    const interactive = screen === 'round' && !finished();
    if (isSequence) {
      const phrase = question.phrases[1];
      return `<section class="harmony-phrase">
        <h3>${question.target!.majorName}</h3>
        ${interactive ? `<div class="harmony-midi">
          <button type="button" class="button button-secondary" data-harmony-action="midi" aria-pressed="${useMidi}">Responder por MIDI</button>
          ${useMidi ? `<button type="button" class="button button-secondary" data-open-midi aria-haspopup="dialog" ${midiConnected() ? 'hidden' : ''}><span data-midi-label>Conectar MIDI</span></button>` : ''}
        </div>` : audioButton('harmony-1', 'Ouvir em ' + question.target!.majorName)}
        ${notesMarkup(phrase, question.target!, { focus: slot, answerSlot: interactive ? slot : -1 })}
        ${interactive ? `<h3 class="harmony-slot">Acorde ${slot + 1} de ${phrase.length} · ${phrase[slot].numeral}</h3>
          <div class="answer-grid">${options.map((item, i) => `<button type="button" class="answer" data-harmony-answer="${i}"><span class="answer-text">${item.label}</span></button>`).join('')}</div>
          <p id="harmony-midi-status" class="harmony-message" role="status">${slotMessage || (useMidi && midiConnected() ? 'Toque as notas juntas. Solte todas as teclas entre acordes.' : '')}</p>` : ''}
      </section>`;
    }
    const midiNote = interactive && question.listening === 'tonic'
      ? `<div class="harmony-midi"><button type="button" class="button button-secondary" data-open-midi aria-haspopup="dialog"><span data-midi-label>Conectar MIDI</span></button></div>`
      : '';
    return `${midiNote}<div class="answer-grid">${options.map((item, i) => {
      const status = !interactive && item.correct ? ' is-correct' : i === answer ? ' is-wrong' : '';
      return `<button type="button" class="answer${status}" data-harmony-answer="${i}" ${interactive ? '' : 'disabled'}>
        <span class="answer-text">${item.label}</span></button>`;
    }).join('')}</div>`;
  }

  function body() {
    if (screen === 'summary') {
      return `<article class="card exercise harmony-card" aria-labelledby="harmony-step-title">
        <h2 id="harmony-step-title" tabindex="-1">Você acertou ${score} de ${questionsPerPhase}</h2>
        <p>${score >= phaseGoal ? 'Meta da fase alcançada.' : 'A meta é acertar pelo menos quatro exercícios. Você pode refazer esta fase para praticar.'}</p>
        <div class="harmony-actions">
          <button type="button" class="button button-secondary" data-harmony-action="example">Rever exemplo</button>
          <button type="button" class="button button-secondary" data-harmony-action="begin">Nova rodada</button>
          ${phase < phases.length - 1 ? '<button type="button" class="button button-primary" data-harmony-action="next-phase">Próxima fase</button>' : ''}
        </div>
      </article>`;
    }
    const question = current();
    const guided = screen === 'example';
    return `<article class="card exercise harmony-card" aria-labelledby="harmony-step-title">
      <div class="exercise-index">${guided ? 'Exemplo guiado' : `Exercício ${index + 1} de ${questionsPerPhase}`}</div>
      <h2 id="harmony-step-title" tabindex="-1">${guided ? phases[phase].title : question.prompt}</h2>
      <p class="exercise-prompt">${guided ? `${question.key.majorName} · ${question.prompt}` : question.listening === 'tonic' && !finished() ? 'Ouça e responda em qualquer oitava.' : question.key.majorName}</p>
      ${clips()}${choices()}
      ${guided || finished() ? `<div class="feedback ${guided || question.options[answer ?? -1]?.correct || (question.sequence && !usedWrongChord) ? 'feedback-good' : 'feedback-retry'}"
        ${guided ? '' : 'id="harmony-answer-result" tabindex="-1" role="status"'}><div><p>${question.explanation}</p></div></div>` : ''}
      <div class="harmony-actions">
        ${guided ? '<button type="button" class="button button-primary" data-harmony-action="begin">Começar fase</button>' : ''}
        ${finished() ? `<button type="button" class="button button-primary" data-harmony-action="next">${index + 1 === questionsPerPhase ? 'Ver resultado' : 'Próximo exercício'}</button>` : ''}
      </div>
    </article>`;
  }

  function render() {
    return `<div class="hero"><div><h1>Funções harmônicas</h1><p>${phases[phase].goal}</p></div></div>
      <nav class="harmony-phases" aria-label="Fases da jornada">${phases.map(({ title }, i) => `
        <button type="button" class="button button-secondary harmony-phase" data-harmony-phase="${i}" ${i === phase ? 'aria-current="step"' : ''}>
          <span>${i + 1}. ${title}</span><small>${best[i] !== null ? `${best[i]}/${questionsPerPhase}${(best[i] ?? 0) >= phaseGoal ? ' · Meta atingida' : ''}` : 'A praticar'}</small>
        </button>`).join('')}</nav>${body()}`;
  }

  function submit(option: number, unlistedNote = false) {
    if (screen !== 'round' || finished()) return;
    const question = current();
    if (question.sequence) {
      if (!slotOptions[option]) return;
      submitChord(slotOptions[option].correct);
      return;
    }
    if (!question.options[option] && !unlistedNote) return;
    answer = option;
    if (question.options[option]?.correct) {
      score++;
      void playCorrectBell();
    }
    stopSound();
    redraw();
    main.querySelector<HTMLElement>('#harmony-answer-result')?.focus({ preventScroll: true });
  }

  function submitChord(correct: boolean) {
    if (!requiresGroup()) return;
    cancelMidi();
    if (!correct) {
      usedWrongChord = true;
      slotMessage = 'Esse acorde não corresponde ao grau. Tente novamente.';
      const status = main.querySelector<HTMLElement>('#harmony-midi-status');
      if (status) status.textContent = slotMessage;
      return;
    }
    void playCorrectBell();
    slot++;
    if (slot === current().sequence!.length) {
      answer = 0;
      if (!usedWrongChord) score++;
    } else {
      slotMessage = 'Correto. Continue para o próximo grau.';
      updateSlotOptions();
    }
    stopSound();
    redraw();
    main.querySelector<HTMLElement>(finished() ? '#harmony-answer-result' : '[data-harmony-answer]')?.focus({ preventScroll: true });
  }

  function handleStroke(stroke: MidiStroke) {
    heldNotes = stroke.notes.length > 0;
    if (screen === 'round' && !finished() && current().listening === 'tonic') {
      if (stroke.down && stroke.notes.length === 1) {
        const choice = current().options.findIndex(item => item.pitchClass === stroke.notes[0] % 12);
        submit(choice, choice === -1);
      }
      return true;
    }
    if (!useMidi || !requiresGroup()) return false;
    if (!heldNotes) {
      clearTimeout(midiTimer);
      releaseRequired = false;
      return true;
    }
    if (!stroke.down || releaseRequired) return true;
    clearTimeout(midiTimer);
    const expected = current().phrases[1][slot];
    const correct = harmonyMatches(expected, stroke.notes);
    if (correct || new Set(stroke.notes.map(note => note % 12)).size >= expected.notes.length) {
      midiTimer = setTimeout(() => submitChord(correct), 140);
    }
    return true;
  }

  function handleClick(button: HTMLButtonElement) {
    const { harmonyPhase, harmonyAction, harmonyAnswer } = button.dataset;
    if (harmonyPhase !== undefined) {
      const selected = Number(harmonyPhase) as Phase;
      if (selected !== phase && phases[selected]) selectPhase(selected);
    } else if (harmonyAnswer !== undefined) submit(Number(harmonyAnswer));
    else if (harmonyAction === 'begin') begin();
    else if (harmonyAction === 'example') selectPhase(phase);
    else if (harmonyAction === 'next-phase' && phase < phases.length - 1) selectPhase((phase + 1) as Phase);
    else if (harmonyAction === 'next') nextQuestion();
    else if (harmonyAction === 'midi') {
      useMidi = !useMidi;
      cancelMidi();
      redraw();
      main.querySelector<HTMLElement>('[data-harmony-action="midi"]')?.focus({ preventScroll: true });
    }
  }

  function sound(id: string) {
    const question = current();
    if (id === 'harmony-resolve') return [...question.phrases[0], harmonyChord(question.key, 1)].map(chord => chord.notes);
    const phrase = question.phrases[Number(id.at(-1))];
    const excerpt = id.startsWith('harmony-end-') ? phrase?.slice(-2) : phrase;
    return excerpt?.map(chord => question.bassOnly ? [chord.notes[0]] : chord.notes);
  }

  function syncMidi() {
    if (!midiConnected()) {
      heldNotes = false;
      cancelMidi();
    }
    if (useMidi && requiresGroup()) {
      const opener = main.querySelector<HTMLElement>('.harmony-midi [data-open-midi]');
      const status = main.querySelector<HTMLElement>('#harmony-midi-status');
      if (opener) opener.hidden = midiConnected();
      if (status) status.textContent = slotMessage || (midiConnected() ? 'Toque as notas juntas. Solte todas as teclas entre acordes.' : '');
    }
  }

  return { render, handleClick, handleStroke, sound, cancelMidi, syncMidi };
}
