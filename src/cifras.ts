import { Player, playCorrectBell } from './audio.ts';
import { element } from './dom.ts';
import type { Icon } from './dom.ts';
import { midiLabel } from './midi.ts';
import type { MidiStroke } from './midi.ts';
import {
  beatsPerChord, chordRound, gradeChord, gradeDetails, playChoice, preferredResponse, timingLabel,
  timingWindows, voicingLabel,
} from './chords-quiz.ts';
import type { ChordExercise, ChordResponse, Repertoire } from './chords-quiz.ts';

interface CifrasOptions {
  main: HTMLElement;
  icon: Icon;
  midiConnected: () => boolean;
}

type Mode = 'study' | 'pulse';
type Input = 'buttons' | 'midi';
type Clock = NonNullable<Awaited<ReturnType<Player['roundClock']>>>;
type Group = { index: number; first: number; last: number; notes: number[]; offset: number | null };

const repertoireLabels: Record<Repertoire, string> = {
  triads: 'Tríades', sevenths: 'Acordes com sétima', inversions: 'Inversões com baixo indicado',
};
const tempos = [45, 60, 75, 90, 105];
const studyTravelSeconds = 1.25;
const midiSpreadMs = 155;
const maxMidiGroupMs = 270;

export function createCifras({ main, icon, midiConnected }: CifrasOptions) {
  const metronome = new Player();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let mode: Mode = 'study';
  let input: Input = 'buttons';
  let repertoire: Repertoire = 'triads';
  let requireRoot = false;
  let bpm = 60;
  let exercises = chordRound(repertoire, true);
  let responses: (ChordResponse | undefined)[] = [];
  let studyMistakes = new Set<number>();
  let index = 0;
  let time = 0;
  let frame = 0;
  let view: HTMLElement | null = null;
  let clock: Clock | null = null;
  let running = false;
  let starting = false;
  let startRevision = 0;
  let studyStart = 0;
  let resumeTime = 0;
  let message = '';
  let messageTone = '';
  let selectedChoice: number | null = null;
  let group: Group | null = null;
  let groupTimer: ReturnType<typeof setTimeout> | undefined;
  let laneWidth = 0;
  let laneObserver: ResizeObserver | undefined;
  let movingCards: HTMLElement[] = [];
  let beatLights: HTMLElement[] = [];
  let choiceButtons: HTMLButtonElement[] = [];
  let finishLine: HTMLElement | undefined;
  let lastBeat = -1;

  const period = () => 60 / bpm;
  const spacing = () => mode === 'study' ? studyTravelSeconds : beatsPerChord * period();
  const goal = () => index * spacing();
  const complete = () => index === exercises.length;
  const capture = () => timingWindows(period()).capture;

  function noteMessage(text: string, tone = '') {
    message = text;
    messageTone = tone;
    if (!view) return;
    const status = element(view, '[data-chord-status]');
    status.textContent = text;
    status.dataset.tone = tone;
  }

  function markup() {
    return `<article class="card cifras-exercise" aria-labelledby="cifras-heading">
      <div class="cifras-heading">
        <div><h1 id="cifras-heading">Cifras no pulso</h1><p>Monte o acorde quando a cifra chegar à linha.</p></div>
        <div class="cifras-actions">
          <div class="cifras-switch" role="group" aria-label="Modo de treino">
            <button type="button" data-cifras-mode="study" aria-pressed="true">Estudo</button>
            <button type="button" data-cifras-mode="pulse" aria-pressed="false">Pulso</button>
          </div>
          <div class="cifras-transport">
            <button type="button" class="button button-secondary" data-cifras-action="restart" hidden>Recomeçar</button>
            <button type="button" class="button button-primary" data-cifras-action="transport"></button>
          </div>
        </div>
      </div>
      <div class="cifras-settings">
        <div><label class="field-label" for="cifras-repertoire">Acordes da rodada</label>
          <div class="select-wrap guide-select">
            <select id="cifras-repertoire">${Object.entries(repertoireLabels).map(([value, name]) =>
              `<option value="${value}">${name}</option>`).join('')}</select>${icon('chevron', 15)}
          </div>
        </div>
        <div><label class="field-label" for="cifras-grading">Correção</label>
          <div class="select-wrap guide-select">
            <select id="cifras-grading">
              <option value="notes">Notas do acorde</option>
              <option value="position">Notas e posição</option>
            </select>${icon('chevron', 15)}
          </div>
        </div>
        <div data-cifras-tempo><label class="field-label" for="cifras-bpm">Andamento</label>
          <div class="select-wrap guide-select">
            <select id="cifras-bpm">${tempos.map(tempo => `<option value="${tempo}">${tempo} BPM</option>`).join('')}</select>${icon('chevron', 15)}
          </div>
        </div>
      </div>
      <section class="cifras-board" aria-label="Esteira de acordes">
        <div class="cifras-board-head">
          <span data-board-tempo></span>
          <div class="cifras-beats" aria-hidden="true">${[1, 2, 3, 4].map(beat => `<span>${beat}</span>`).join('')}</div>
          <span data-chord-count></span>
        </div>
        <div class="cifras-lane" aria-hidden="true">
          <div class="cifras-guides"></div>
          <div class="cifras-line"><span>Toque aqui</span></div>
          <div data-chord-lane-cards></div>
        </div>
      </section>
      <div class="cifras-answer">
        <div class="cifras-answer-head">
          <h2 data-chord-question></h2>
          <div class="cifras-switch" role="group" aria-label="Tipo de resposta">
            <button type="button" data-cifras-input="buttons" aria-pressed="true">Botões</button>
            <button type="button" data-cifras-input="midi" aria-pressed="false">MIDI</button>
          </div>
        </div>
        <div class="answer-grid cifras-choices" data-chord-choices aria-label="Alternativas"></div>
        <div class="cifras-midi-prompt" data-chord-midi hidden>
          <span data-chord-midi-notes></span>
          <button type="button" class="inline-midi" data-open-midi aria-haspopup="dialog">${icon('midi', 16)}<span data-midi-label>Conectar MIDI</span></button>
        </div>
        <p class="cifras-feedback" data-chord-status role="status"></p>
      </div>
      <section class="cifras-review" aria-label="Resultado da rodada" data-chord-review hidden></section>
    </article>`;
  }

  function mount() {
    main.innerHTML = markup();
    view = element(main, '.cifras-exercise');
    element<HTMLSelectElement>(view, '#cifras-repertoire').value = repertoire;
    element<HTMLSelectElement>(view, '#cifras-grading').value = requireRoot ? 'position' : 'notes';
    element<HTMLSelectElement>(view, '#cifras-bpm').value = String(bpm);
    beatLights = [...view.querySelectorAll<HTMLElement>('.cifras-beats span')];
    finishLine = element(view, '.cifras-line');
    const lane = element(view, '.cifras-lane');
    laneWidth = lane.clientWidth;
    laneObserver = new ResizeObserver(() => {
      laneWidth = lane.clientWidth;
      drawLane();
    });
    laneObserver.observe(lane);
    drawCards();
    updateOptions();
    updateControls();
    updateReview();
    noteMessage(message || 'A primeira cifra está na linha.', messageTone);
  }

  function drawCards() {
    if (!view) return;
    const lane = element(view, '[data-chord-lane-cards]');
    lane.innerHTML = exercises.map(chord => `<span class="cifras-chord">${chord.symbol}</span>`).join('');
    movingCards = [...lane.querySelectorAll<HTMLElement>('.cifras-chord')];
    lastBeat = -1;
    drawLane();
  }

  function drawLane() {
    const extent = spacing();
    const displayTime = reducedMotion.matches ? Math.floor(time / extent) * extent : time;
    movingCards.forEach((card, position) => {
      const distance = position - displayTime / extent;
      const x = laneWidth * (.21 + distance * .28);
      card.style.setProperty('--chord-x', `${x}px`);
      card.hidden = x < -68 || x > laneWidth + 80;
      card.classList.toggle('is-at-line', position === index && Math.abs(time - goal()) <= (mode === 'study' ? .04 : timingWindows(period()).onBeat));
      card.classList.toggle('is-past', position < index);
    });
    const newBeat = mode === 'pulse' ? ((Math.floor(time / period()) % 4) + 4) % 4 : 0;
    if (lastBeat !== newBeat) {
      beatLights.forEach((light, i) => light.classList.toggle('is-beat', i === newBeat));
      lastBeat = newBeat;
    }
    finishLine?.classList.toggle('is-ready', !complete() && (mode === 'study'
      ? !running && time >= goal() : running && Math.abs(time - goal()) <= timingWindows(period()).onBeat));
  }

  function updateControls() {
    if (!view) return;
    for (const button of view.querySelectorAll<HTMLButtonElement>('[data-cifras-mode], [data-cifras-input]')) {
      button.setAttribute('aria-pressed', String(button.dataset.cifrasMode === mode || button.dataset.cifrasInput === input));
    }
    element(view, '[data-cifras-tempo]').hidden = mode !== 'pulse';
    element(view, '[data-board-tempo]').textContent = mode === 'pulse' ? `${bpm} BPM · 4/4` : 'Estudo livre';
    element(view, '.cifras-beats').hidden = mode !== 'pulse';
    const transport = element<HTMLButtonElement>(view, '[data-cifras-action="transport"]');
    const restart = element<HTMLButtonElement>(view, '[data-cifras-action="restart"]');
    restart.hidden = mode !== 'pulse';
    restart.disabled = starting || (!running && time === -spacing());
    transport.disabled = starting;
    transport.textContent = starting ? 'Preparando áudio…' : running ? 'Pausar'
      : complete() ? 'Nova rodada' : mode === 'study' && time >= goal() ? 'Recomeçar'
      : mode === 'pulse' && time === -spacing() ? 'Iniciar' : 'Continuar';
  }

  function updateOptions() {
    if (!view) return;
    const exercise = exercises[index];
    element(view, '[data-chord-count]').textContent = `${Math.min(index + 1, exercises.length)} de ${exercises.length}`;
    element(view, '[data-chord-question]').textContent = exercise
      ? input === 'buttons' ? `Quais notas formam ${exercise.symbol}?` : `Toque ${exercise.symbol}`
      : 'Rodada concluída';
    const choices = element(view, '[data-chord-choices]');
    choices.hidden = !exercise || input !== 'buttons';
    choices.innerHTML = exercise && input === 'buttons' ? exercise.choices.map((choice, i) =>
      `<button type="button" class="answer" data-chord-choice="${i}"><span class="answer-letter">${String.fromCharCode(65 + i)}</span><span class="answer-text">${voicingLabel(choice)}</span></button>`).join('') : '';
    choiceButtons = [...choices.querySelectorAll('button')];
    element(view, '[data-chord-midi]').hidden = !exercise || input !== 'midi';
    syncMidi();
    syncChoices();
  }

  function syncMidi() {
    if (!view) return;
    if (input === 'midi' && !midiConnected()) pause();
    showHeldNotes([]);
  }

  function showHeldNotes(notes: readonly number[]) {
    if (!view) return;
    element(view, '[data-chord-midi-notes]').textContent = midiConnected()
      ? notes.length ? [...new Set(notes)].sort((a, b) => a - b).map(note => midiLabel(note)).join(' · ')
        : exercises[index]?.target.bass || requireRoot
          ? 'Toque as notas juntas. Use o baixo da cifra ou a fundamental se a cifra estiver sem barra.'
          : 'Toque as notas do acorde juntas.'
      : 'Conecte um instrumento para responder.';
  }

  function syncChoices() {
    const available = studyReady() || pulseCanAnswer(time);
    for (const [i, button] of choiceButtons.entries()) {
      button.disabled = !available || (mode === 'pulse' && selectedChoice !== null);
      button.classList.toggle('is-selected', selectedChoice === i);
      button.setAttribute('aria-pressed', String(selectedChoice === i));
    }
  }

  function studyReady() {
    return mode === 'study' && !complete() && !running && time >= goal();
  }

  function pulseCanAnswer(at: number) {
    return mode === 'pulse' && running && !complete() && Math.abs(at - goal()) <= capture();
  }

  function updateReview() {
    if (!view) return;
    const review = element(view, '[data-chord-review]');
    review.hidden = !complete();
    if (!complete()) return;
    const correct = responses.filter(response => response?.grade.correct).length;
    const onTime = responses.filter(response => response?.offset != null && timingLabel(response.offset, period()) === 'No tempo').length;
    const hasReview = exercises.some((_, i) => needsReview(i));
    review.innerHTML = `
      <div class="cifras-review-head">
        <p><strong>${correct} de ${exercises.length}</strong> acordes corretos${mode === 'pulse' ? ` · <strong>${onTime}</strong> no tempo` : ''}</p>
        ${hasReview ? '<button type="button" class="button button-secondary" data-cifras-action="review">Revisar erros</button>' : ''}
      </div>
      <ul>${exercises.map((chord, i) => {
        const result = responses[i];
        const timing = result?.offset == null ? '' : `${timingLabel(result.offset, period())} · ${Math.round(Math.abs(result.offset) * 1000)} ms`;
        return `<li><strong>${chord.symbol}</strong><span>${result ? gradeDetails(result.grade) : 'Sem resposta'}
          ${!result?.grade.correct ? `<small>${voicingLabel(chord.target)}</small>` : ''}
          ${mode === 'study' && studyMistakes.has(i) ? '<small>Acertou após tentar de novo</small>' : ''}</span>
          ${timing ? `<span class="cifras-timing">${timing}</span>` : ''}</li>`;
      }).join('')}</ul>`;
  }

  function needsReview(i: number) {
    const response = responses[i];
    return !response?.grade.correct || studyMistakes.has(i)
      || (response.offset !== null && timingLabel(response.offset, period()) !== 'No tempo');
  }

  function clearGroup() {
    clearTimeout(groupTimer);
    group = null;
  }

  function freeze() {
    startRevision++;
    running = false;
    starting = false;
    cancelAnimationFrame(frame);
    clock = null;
    metronome.stop();
    clearGroup();
  }

  function pause() {
    if (!running && !starting) {
      clearGroup();
      return;
    }
    if (clock) {
      time = Math.max(time, clock.elapsedAt());
      movePulse(time);
      if (complete()) return;
    }
    freeze();
    updateControls();
    syncChoices();
    drawLane();
    noteMessage('Rodada pausada.');
  }

  function leave() {
    pause();
    laneObserver?.disconnect();
    view = null;
    finishLine = undefined;
    movingCards = [];
    choiceButtons = [];
    beatLights = [];
  }

  function reset(questions = chordRound(repertoire), animateFirst = false) {
    freeze();
    exercises = questions;
    responses = Array(questions.length);
    studyMistakes = new Set();
    index = 0;
    selectedChoice = null;
    time = mode === 'pulse' ? -spacing() : animateFirst ? -.85 : 0;
    drawCards();
    updateOptions();
    updateControls();
    updateReview();
    noteMessage(mode === 'pulse' ? 'A rodada começa com quatro tempos de contagem.' : animateFirst
      ? 'Aguarde a cifra chegar à linha.' : `${exercises[0].symbol} na linha. Responda quando estiver pronto.`);
  }

  function finish() {
    freeze();
    updateControls();
    updateOptions();
    updateReview();
    drawLane();
    noteMessage('Rodada concluída.');
  }

  function nextChord() {
    index++;
    selectedChoice = null;
    if (complete()) finish();
    else updateOptions();
  }

  function movePulse(at: number) {
    while (!complete() && at > goal() + capture()) {
      completeGroup();
      nextChord();
      if (!complete()) noteMessage(responses[index - 1] ? 'Prepare a próxima cifra.' : 'A cifra passou. Prepare a próxima.');
    }
  }

  function step() {
    if (!running) return;
    if (mode === 'pulse' && clock) {
      time = Math.max(resumeTime, clock.elapsedAt());
      movePulse(time);
      syncChoices();
    } else if (mode === 'study') {
      time = Math.min(goal(), resumeTime + (performance.now() - studyStart) / 1000);
      if (time >= goal()) {
        freeze();
        updateControls();
        updateOptions();
        noteMessage(`${exercises[index].symbol} na linha. ${input === 'midi' ? 'Toque o acorde.' : 'Escolha as notas.'}`);
      }
    }
    drawLane();
    if (running) frame = requestAnimationFrame(step);
  }

  async function start() {
    if (complete() || running || starting) return;
    if (input === 'midi' && !midiConnected()) {
      noteMessage('Conecte o instrumento MIDI antes de começar.', 'retry');
      return;
    }
    resumeTime = time;
    if (mode === 'pulse') {
      const revision = ++startRevision;
      starting = true;
      updateControls();
      try {
        const track = await metronome.roundClock(bpm, time, (exercises.length - 1) * beatsPerChord + 1);
        if (revision !== startRevision) return;
        if (!track) throw new Error('Metrônomo indisponível');
        clock = track;
      } catch {
        if (revision !== startRevision) return;
        starting = false;
        updateControls();
        noteMessage('O metrônomo não iniciou. Tente iniciar novamente ou use o modo Estudo.', 'retry');
        return;
      }
      starting = false;
      if (time === -spacing()) noteMessage('Contagem. Toque na linha ao fim dos quatro tempos.');
    } else studyStart = performance.now();
    running = true;
    updateControls();
    syncChoices();
    frame = requestAnimationFrame(step);
  }

  function respond(notes: readonly number[], offset: number | null) {
    const exercise = exercises[index];
    if (!exercise) return;
    const grade = gradeChord(exercise, notes, requireRoot);
    if (mode === 'pulse') {
      responses[index] = preferredResponse(responses[index], { grade, offset });
      return;
    }
    if (!studyReady()) return;
    if (!grade.correct) {
      studyMistakes.add(index);
      noteMessage(`${gradeDetails(grade)}. Tente novamente.`, 'retry');
      return;
    }
    responses[index] = { grade, offset: null };
    void playCorrectBell();
    noteMessage(`Correto · ${voicingLabel(exercise.target)}.`, 'correct');
    nextChord();
    if (!complete()) void start();
  }

  function completeGroup() {
    const pending = group;
    clearGroup();
    if (!pending || pending.index !== index) return;
    respond(pending.notes, pending.offset);
  }

  function handleStroke(stroke: MidiStroke) {
    if (!view || input !== 'midi') return false;
    showHeldNotes(stroke.notes);
    if (!stroke.down || complete()) return true;
    const at = clock?.elapsedAt(stroke.timestamp) ?? time;
    // Use the MIDI event time before advancing so a delayed frame cannot drop a valid attack.
    if (mode === 'pulse' && running) movePulse(at);
    if (!studyReady() && !pulseCanAnswer(at)) return true;

    if (!group || group.index !== index || stroke.timestamp - group.first > maxMidiGroupMs || stroke.timestamp - group.last > midiSpreadMs) {
      completeGroup();
      if (!studyReady() && !pulseCanAnswer(at)) return true;
      group = {
        index, first: stroke.timestamp, last: stroke.timestamp, notes: stroke.notes,
        offset: mode === 'pulse' ? at - goal() : null,
      };
    } else {
      group.last = stroke.timestamp;
      group.notes = stroke.notes;
    }
    clearTimeout(groupTimer);
    groupTimer = setTimeout(completeGroup, Math.max(0, Math.min(midiSpreadMs, maxMidiGroupMs - (group.last - group.first))));
    if (mode === 'pulse') noteMessage('Resposta MIDI recebida.');
    return true;
  }

  function handleClick(button: HTMLButtonElement, timestamp: number) {
    const requestedMode = button.dataset.cifrasMode;
    if ((requestedMode === 'study' || requestedMode === 'pulse') && requestedMode !== mode) {
      mode = requestedMode;
      reset(exercises);
    }
    const requestedInput = button.dataset.cifrasInput;
    if ((requestedInput === 'buttons' || requestedInput === 'midi') && requestedInput !== input) {
      if (requestedInput === 'midi' && !midiConnected()) pause();
      input = requestedInput;
      clearGroup();
      updateControls();
      updateOptions();
    }
    if (button.dataset.chordChoice !== undefined && input === 'buttons') {
      const at = clock?.elapsedAt(timestamp) ?? time;
      if (mode === 'pulse' && running) movePulse(at);
      if ((!studyReady() && !pulseCanAnswer(at)) || selectedChoice !== null) return;
      const choice = exercises[index].choices[Number(button.dataset.chordChoice)];
      if (!choice) return;
      const isPulse = mode === 'pulse';
      if (isPulse) selectedChoice = Number(button.dataset.chordChoice);
      respond(playChoice(choice), isPulse ? at - goal() : null);
      if (isPulse) noteMessage('Resposta registrada.');
      syncChoices();
    }
    switch (button.dataset.cifrasAction) {
      case 'transport':
        if (running) pause();
        else {
          if (complete()) reset(chordRound(repertoire), true);
          else if (mode === 'study' && studyReady()) reset(exercises, true);
          void start();
        }
        break;
      case 'restart':
        if (mode !== 'pulse') break;
        reset(exercises);
        void start();
        break;
      case 'review':
        reset(exercises.filter((_, i) => needsReview(i)));
        if (mode === 'pulse') void start();
        break;
    }
  }

  function handleChange(field: HTMLSelectElement) {
    if (field.id === 'cifras-grading' && (field.value === 'notes' || field.value === 'position')) {
      requireRoot = field.value === 'position';
      reset(exercises);
    }
    if (field.id === 'cifras-bpm' && tempos.includes(Number(field.value))) {
      bpm = Number(field.value);
      reset(exercises);
    }
    if (field.id === 'cifras-repertoire' && Object.hasOwn(repertoireLabels, field.value)) {
      repertoire = field.value as Repertoire;
      reset(chordRound(repertoire, true));
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  return { mount, leave, pause, handleClick, handleChange, handleStroke, syncMidi };
}
