export interface MidiStroke {
  down: boolean;
  notes: number[];
  timestamp: number;
}

interface MidiOptions {
  dialog: HTMLDialogElement;
  onNote: (note: number) => boolean;
  onStroke?: (stroke: MidiStroke) => boolean;
  onActivity: () => void;
  onChange: (message: string) => void;
}

import { element } from './dom.ts';
import type { Pitch } from './music.ts';
import { Player } from './audio.ts';
import { noteName, pitch } from './music.ts';

const chromatic: [string, number][] = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
  ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];

export function noteOn(data: Uint8Array | null | undefined) {
  if (data?.length !== 3) return null;
  const [status, midi, velocity] = data;
  if ((status & 0xf0) !== 0x90 || midi > 127 || velocity === 0 || velocity > 127) return null;
  return midi;
}

export function isMidiActivity(data: Uint8Array | null | undefined) {
  const status = data?.[0];
  if (status === undefined) return false;
  // Channel messages and transport controls count as activity. Clock and active sensing run on their own.
  return (status >= 0x80 && status < 0xf0) || (status >= 0xfa && status <= 0xfc);
}

export function midiLabel(midi: number, spelling?: Pitch) {
  const [letter, accidental] = chromatic[midi % 12];
  const name = noteName(spelling ?? pitch(letter, Math.floor(midi / 12) - 1, accidental));
  const octave = spelling ? spelling.octave + (midi - spelling.midi) / 12 : Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function portLabel(port: MIDIInput) {
  return port.name || port.manufacturer || 'Entrada MIDI';
}

function isMiniLabMidi(port: MIDIInput) {
  return /minilab\s*3\s+midi\b/i.test(portLabel(port));
}

function preferredInput(ports: MIDIInput[]) {
  return ports.find(isMiniLabMidi)
    ?? ports.find(port => !/mcu|hui|din thru|analog lab|\balv\b/i.test(portLabel(port)))
    ?? ports[0];
}

export function createMidi({ dialog, onNote, onStroke, onActivity, onChange }: MidiOptions) {
  const inputSection = element(dialog, '#midi-ports');
  const selector = element<HTMLSelectElement>(dialog, '#midi-input');
  const test = element(dialog, '#midi-test');
  const testNote = element(dialog, '#midi-test-note');
  const testMessage = element(dialog, '#midi-test-message');
  const status = element(dialog, '#midi-status');
  const monitorToggle = element<HTMLInputElement>(dialog, '#midi-monitor');
  const monitorStatus = element(dialog, '#midi-monitor-status');
  const confirm = element<HTMLButtonElement>(dialog, '#midi-confirm');
  const disconnect = element(dialog, '#midi-disconnect');
  const retry = element(dialog, '#midi-retry');
  const monitor = new Player();
  const held = new Map<number, number>();

  let access: MIDIAccess | undefined;
  let requesting = false;
  let attached: MIDIInput | undefined;
  let transport: MIDIInput | undefined;
  let confirmed: MIDIInput | undefined;
  let tested = false;
  let returnFocus: HTMLElement | undefined;

  function connected() {
    return Boolean(confirmed && confirmed.state === 'connected');
  }

  function setTestNote(note: number | null = null) {
    tested = note !== null;
    test.classList.toggle('has-signal', tested);
    testNote.hidden = !tested;
    testNote.textContent = note !== null ? midiLabel(note) : '';
    testMessage.textContent = tested ? 'Sinal recebido. Você pode confirmar a conexão.' : 'Toque uma tecla para testar.';
    confirm.disabled = !tested;
  }

  function setStatus(message = '', retryable = false) {
    status.textContent = message;
    retry.hidden = !retryable;
  }

  function monitorError() {
    monitorToggle.checked = false;
    monitorStatus.textContent = 'O som do Clovis não iniciou. Você pode continuar usando o MIDI.';
  }

  function receive(event: MIDIMessageEvent) {
    if (!attached || event.currentTarget !== attached || attached.state !== 'connected') return;
    const fromConfirmedInput = attached === confirmed;
    if (fromConfirmedInput && isMidiActivity(event.data)) onActivity();
    const note = noteOn(event.data);
    let usedByChord = false;
    if (!dialog.open && fromConfirmedInput && event.data?.length === 3) {
      const [status, pitch, control] = event.data;
      const kind = status & 0xf0;
      const key = (status & 0x0f) * 128 + pitch;
      if (kind === 0xb0 && (pitch === 120 || pitch === 123)) {
        const channel = status & 0x0f;
        for (const heldKey of held.keys()) if (Math.floor(heldKey / 128) === channel) held.delete(heldKey);
      }
      if (kind === 0x80 || kind === 0x90) {
        const down = kind === 0x90 && control !== 0;
        if (down) held.set(key, pitch);
        else held.delete(key);
        usedByChord = onStroke?.({ down, notes: [...held.values()], timestamp: event.timeStamp }) ?? false;
      }
    }
    if (note === null) return;
    const consumed = dialog.open || (fromConfirmedInput && (usedByChord || onNote(note)));
    if (!consumed) return;
    if (dialog.open) setTestNote(note);
    if (monitorToggle.checked) monitor.strike(note);
  }

  function receiveTransport(event: MIDIMessageEvent) {
    if (transport && event.currentTarget === transport && transport.state === 'connected' && isMidiActivity(event.data)) onActivity();
  }

  function listenTransport(port?: MIDIInput) {
    if (port === transport) return;
    if (transport) {
      transport.removeEventListener('midimessage', receiveTransport);
      void transport.close().catch(() => {});
    }
    transport = port;
    if (port) {
      port.addEventListener('midimessage', receiveTransport);
      void port.open().catch(() => {});
    }
  }

  function refreshTransport(ports: MIDIInput[]) {
    // MiniLab 3 can send transport buttons on its separate MCU/HUI port.
    // Pair it only when there is one unambiguous controller.
    if (attached !== confirmed || !confirmed || !isMiniLabMidi(confirmed) || ports.filter(isMiniLabMidi).length !== 1) {
      listenTransport(undefined);
      return;
    }
    const candidates = ports.filter(port => /minilab\s*3.*(?:mcu|hui)/i.test(portLabel(port)));
    listenTransport(candidates.length === 1 ? candidates[0] : undefined);
  }

  function listen(port?: MIDIInput) {
    if (port === attached) return;
    listenTransport(undefined);
    held.clear();
    if (attached) {
      attached.removeEventListener('midimessage', receive);
      void attached.close().catch(() => {});
    }
    attached = port;
    if (!port) return;
    port.addEventListener('midimessage', receive);
    void port.open().catch(() => {
      if (attached !== port || !dialog.open || port.state !== 'connected') return;
      setStatus('Não foi possível abrir esta entrada. Selecione outra ou reconecte o cabo.');
    });
  }

  function refreshPorts() {
    const ports = access ? [...access.inputs.values()].filter(port => port.state === 'connected') : [];
    if (confirmed && !ports.includes(confirmed)) {
      confirmed = undefined;
      monitor.stop();
      onChange('Instrumento MIDI desconectado.');
    }
    if (!dialog.open) {
      listen(confirmed);
      refreshTransport(ports);
      return;
    }

    disconnect.hidden = !connected();
    inputSection.hidden = !ports.length;
    if (!ports.length) {
      listen(undefined);
      setTestNote();
      setStatus('Nenhum instrumento MIDI encontrado. Conecte o cabo USB e ligue o instrumento.');
      return;
    }

    const selected = attached && ports.includes(attached) ? attached : confirmed ?? preferredInput(ports);
    if (selector.options.length !== ports.length || ports.some((port, index) => selector.options[index]?.value !== port.id)) {
      selector.replaceChildren(...ports.map(port => new Option(portLabel(port), port.id)));
    }
    selector.value = selected.id;

    if (selected !== attached) {
      setTestNote();
      listen(selected);
      monitor.stop();
      setStatus();
    }
  }

  async function requestAccess() {
    if (requesting) return;
    if (typeof navigator.requestMIDIAccess !== 'function') {
      setStatus('Este navegador não oferece Web MIDI. Abra o Clovis diretamente no Chrome para conectar.');
      return;
    }

    requesting = true;
    setStatus('Aguardando a permissão de MIDI do navegador…');
    try {
      access = await navigator.requestMIDIAccess({ sysex: false });
      access.addEventListener('statechange', refreshPorts);
      setStatus();
      refreshPorts();
    } catch (error) {
      const denied = error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name);
      setStatus(denied
        ? 'A permissão de MIDI não foi concedida. Confira as permissões deste site no navegador ou abra o Clovis diretamente no Chrome.'
        : 'Não foi possível iniciar o MIDI. Verifique a conexão e tente novamente.', true);
    } finally {
      requesting = false;
    }
  }

  function open(origin: HTMLElement) {
    if (dialog.open) return;
    returnFocus = origin;
    held.clear();
    tested = false;
    inputSection.hidden = true;
    monitorStatus.textContent = '';
    setTestNote();
    setStatus();
    disconnect.hidden = !connected();
    dialog.showModal();
    if (access) refreshPorts();
    else if (requesting) setStatus('Aguardando a permissão de MIDI do navegador…');
    else void requestAccess();
  }

  selector.addEventListener('change', () => {
    const port = access?.inputs.get(selector.value);
    setTestNote();
    monitor.stop();
    setStatus();
    listen(port?.state === 'connected' ? port : undefined);
  });
  monitorToggle.addEventListener('change', () => {
    monitorStatus.textContent = '';
    if (monitorToggle.checked) void monitor.runningContext().catch(monitorError);
    else monitor.stop();
  });
  confirm.addEventListener('click', () => {
    if (!tested || attached?.state !== 'connected') return;
    confirmed = attached;
    onChange(`${portLabel(confirmed)} conectado ao Clovis.`);
    dialog.close();
  });
  disconnect.addEventListener('click', () => {
    confirmed = undefined;
    onChange('Instrumento MIDI desconectado.');
    dialog.close();
  });
  retry.addEventListener('click', () => void requestAccess());
  dialog.querySelectorAll('[data-close-midi]').forEach(button =>
    button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    monitor.stop();
    refreshPorts();
    returnFocus?.focus({ preventScroll: true });
  });

  return { open, connected };
}
