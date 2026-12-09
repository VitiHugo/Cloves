export interface MelodyEvent {
  note: Pitch;
  beats: number;
}
interface StaffOptions {
  notes?: Pitch[];
  count?: number;
  highlight?: boolean;
  compact?: boolean;
}
interface MelodyOptions {
  events: MelodyEvent[];
  count?: number;
  metered?: boolean;
  show?: number;
  anchor?: boolean;
  cursor?: number;
  wrong?: boolean;
}

import type { Pitch } from './music.ts';
import { noteName, pitch, signature, signatureCount } from './music.ts';
import trebleClef from './treble-clef.ts';

const bottomY = 121;
const lineGap = 17;
const bottomStep = pitch('E', 4).step;
const topStep = pitch('F', 5).step;
const middleStep = pitch('B', 4).step;
const noteHeadWidth = 11.5;
const noteHeadHeight = 8.2;
const noteHeadAngle = -16;

export function staffY(note: Pick<Pitch, 'step'>) {
  return bottomY - (note.step - bottomStep) * lineGap / 2;
}

function horizontal(x1: number, x2: number, y: number, style: string) {
  return `<line class="${style}" x1="${x1}" x2="${x2}" y1="${y}" y2="${y}"/>`;
}

function staffLines(inset: number, end: number) {
  return Array.from({ length: 5 }, (_, i) => horizontal(inset, end, bottomY - i * lineGap, 'staff-line')).join('');
}

function signatureDrawing(count: number | undefined, x: number, gap: number) {
  return count === undefined ? '' : signature(count).map((note, i) =>
    accidentalGlyph(note, x + i * gap, staffY(note))).join('');
}

function clef(x: number) {
  // Noto Music's staff has 244 units between lines, with G at 256.
  const scale = lineGap / 244;
  const y = staffY(pitch('G', 4)) + 256 * scale;
  return `<path class="clef" transform="translate(${x - 355.5 * scale} ${y}) scale(${scale} ${-scale})" d="${trebleClef}"/>`;
}

function noteHead(x: number, y: number, { variant = '', hollow = false } = {}) {
  const className = ['note-head', hollow && 'half-note', variant].filter(Boolean).join(' ');
  const inset = hollow ? 1 : 0;
  return `<ellipse class="${className}" cx="${x}" cy="${y}" rx="${noteHeadWidth - inset}" ry="${noteHeadHeight - inset}"
    transform="rotate(${noteHeadAngle} ${x} ${y})"/>`;
}

function noteStem(x: number, y: number, end: number, up: boolean) {
  const direction = up ? 1 : -1;
  const stemX = x + direction * 10.5;
  const start = y - direction * 1.7;
  return `<line class="stem" x1="${stemX}" x2="${stemX}" y1="${start}" y2="${end}"/>`;
}

function accidentalGlyph(note: Pitch, x: number, y: number) {
  const shapes: Record<number, string> = {
    '-2': 'M -5 -13 V 8 Q 5 4 1 -2 Q -1 -5 -5 -1 M 4 -13 V 8 Q 14 4 10 -2 Q 8 -5 4 -1',
    '-1': 'M -3 -15 V 8 Q 9 2 5 -3 Q 2 -6 -3 -1',
    '0': 'M -3.5 -13 V 6 L 3.5 3 M 3.5 13 V -6 L -3.5 -3',
    '1': 'M -3.2 -10 V 12 M 3.2 -12 V 10 M -7 -2 L 7 -6 M -7 5 L 7 1',
    '2': 'M -5 -5 L 5 5 M -5 5 L 5 -5',
  };
  const shape = shapes[note.accidental];
  return `<path class="accidental" d="${shape}" transform="translate(${x} ${y})"/>`;
}

function ledgerLines(note: Pitch, x: number) {
  const lines = [];
  for (let step = bottomStep - 2; step >= note.step; step -= 2) {
    lines.push(horizontal(x - 17, x + 17, staffY({ step }), 'ledger'));
  }
  for (let step = topStep + 2; step <= note.step; step += 2) {
    lines.push(horizontal(x - 17, x + 17, staffY({ step }), 'ledger'));
  }
  return lines;
}

function chordDrawing(notes: Pitch[], x: number, highlight: boolean, count?: number) {
  const low = staffY(notes[0]);
  const high = staffY(notes[notes.length - 1]);
  const up = (low + high) / 2 >= bottomY - 2 * lineGap;
  const end = up ? Math.max(5, high - 35) : Math.min(166, low + 35);
  const start = up ? low : high;
  const columns: number[] = [];
  const accidentals: string[] = [];
  const keyNotes = new Map(signature(count ?? 0).map(note => [note.letter, note.accidental]));
  for (const note of [...notes].reverse()) {
    if (note.accidental === (keyNotes.get(note.letter) ?? 0)) continue;
    const y = staffY(note);
    let column = columns.findIndex(lastY => y - lastY >= 26);
    if (column === -1) column = columns.length;
    columns[column] = y;
    accidentals.push(accidentalGlyph(note, x - 26 - column * 17, y));
  }
  return `${[...new Set(notes.flatMap(note => ledgerLines(note, x)))].join('')}
    ${highlight ? `<circle class="bass-halo" cx="${x}" cy="${low}" r="15"/>` : ''}
    ${noteStem(x, start, end, up)}
    ${accidentals.join('')}
    ${notes.map((note, index) => noteHead(x, staffY(note), { variant: index === 0 && highlight ? 'bass-note' : '' })).join('')}`;
}

export function staff({ notes = [], count, highlight = false, compact = false }: StaffOptions) {
  const width = compact ? 252 : 460;
  const inset = compact ? 12 : 19;
  const clefX = compact ? 44 : 59;
  const noteX = compact ? 159 : 255;
  const thin = staffLines(inset, width - inset);
  const signs = signatureDrawing(count, clefX + 42, compact ? 18 : 25);
  const label = notes.length
    ? `Clave de sol. Notas do grave ao agudo: ${notes.map(note => `${noteName(note)} ${note.octave}`).join(', ')}.`
    : `Clave de sol. ${signatureCount(count ?? 0)}${count ? ': ' + signature(count).map(noteName).join(', ') : ''}.`;
  return `<svg class="staff-svg" viewBox="0 0 ${width} 174" role="img" aria-label="${label}" focusable="false">
    ${thin}${clef(clefX)}${signs}${notes.length ? chordDrawing(notes, noteX, highlight, count) : ''}
  </svg>`;
}

export function melodyStaff({ events, count = 0, metered = false, show = 0, anchor = false, cursor = -1, wrong = false }: MelodyOptions) {
  const firstSign = 83;
  const signGap = 19;
  const afterSigns = firstSign + Math.abs(count) * signGap;
  const meterX = afterSigns + 3;
  const firstNote = metered ? meterX + 32 : afterSigns + 14;
  const interval = metered ? 41 : 43;
  const totalSpace = metered ? events.reduce((beats, event) => beats + event.beats, 0) : events.length;
  const end = metered ? firstNote + totalSpace * interval - 12 : firstNote + (totalSpace - 1) * interval + 32;
  let elapsed = 0;

  const symbols = events.map(({ note, beats }, i) => {
    const x = firstNote + elapsed * interval;
    const y = staffY(note);
    const label = i < show ? noteName(note) : '';
    const active = i === cursor;
    const anchored = anchor && i === 0;
    const up = note.step < middleStep;
    const stemY = y + (up ? -36 : 36);
    const bar = metered && elapsed && elapsed % 4 === 0
      ? `<line class="barline" x1="${x - 18}" x2="${x - 18}" y1="53" y2="121"/>` : '';
    const dotClass = active && wrong ? 'melody-wrong' : active || anchored ? 'melody-focus' : '';
    elapsed += metered ? beats : 1;
    return `<g class="melody-event">
      ${bar}${ledgerLines(note, x).join('')}
      ${dotClass ? `<circle class="${active && wrong ? 'melody-halo-error' : 'bass-halo'}" cx="${x}" cy="${y}" r="14"/>` : ''}
      ${noteStem(x, y, stemY, up)}
      ${noteHead(x, y, { variant: dotClass, hollow: beats === 2 })}
      ${label ? `<text class="melody-label" text-anchor="middle" x="${x}" y="181">${label}</text>` : ''}
    </g>`;
  }).join('');
  const meter = metered ? `<text class="time-signature" text-anchor="middle" x="${meterX}" y="84">4</text>
    <text class="time-signature" text-anchor="middle" x="${meterX}" y="118">4</text>` : '';
  const ending = metered ? `<path class="barline" d="M ${end - 5} 53 V 121"/><path class="barline final-bar" d="M ${end} 53 V 121"/>` : '';
  const alt = `Clave de sol. ${signatureCount(count)}.${metered ? ' Compasso quatro por quatro.' : ''} ${events.map(({ note, beats }) =>
    noteName(note) + ' ' + note.octave + (metered ? (beats === 2 ? ', mínima' : ', semínima') : '')).join('; ')}.`;
  return `<svg class="staff-svg melody-svg" viewBox="0 0 ${end + 15} 198" role="img" aria-label="${alt}" focusable="false">
    ${staffLines(15, end)}${clef(44)}${signatureDrawing(count, firstSign, signGap)}${meter}${symbols}${ending}
  </svg>`;
}
