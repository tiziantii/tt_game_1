// Die Musik des Spiels, als Noten aufgeschrieben (eigene Melodien, nichts nachgebaut).
// Abgespielt wird sie in `src/audio/music.ts` mit kleinen Retro-Klängen (wie alte Handheld-Spiele).
//
// So liest man die Noten: „A5/4“ = Ton A in Oktave 5, 4 Schritte lang.
// Ein Schritt ist eine Sechzehntelnote, ein Takt hat 16 Schritte. „./2“ = 2 Schritte Pause.
// Schlagzeug: pro Takt 16 Zeichen. k = Pauke, s = Trommel, h = Becken, . = nichts.

export type Instrument = 'lead' | 'harmony' | 'bass';
export type DrumKind = 'kick' | 'snare' | 'hat';

export interface NoteEvent {
  step: number; // ab welchem Schritt
  len: number; // wie viele Schritte lang
  midi: number; // Tonhöhe (60 = C4)
}

export interface DrumEvent {
  step: number;
  kind: DrumKind;
}

export interface Song {
  name: string;
  bpm: number;
  bars: number;
  tracks: { instrument: Instrument; volume: number; notes: NoteEvent[] }[];
  drums: { volume: number; hits: DrumEvent[] };
}

export const STEPS_PER_BAR = 16;

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** „C#5“ oder „Bb3“ in eine Tonhöhe (MIDI-Nummer) umrechnen. */
export function noteToMidi(name: string): number {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error(`Unbekannte Note: ${name}`);
  const shift = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + NOTE_INDEX[m[1]] + shift;
}

/** Eine Notenzeile wie „C5/4 A4/2 ./2“ in Noten umwandeln. */
export function parseNotes(line: string): { notes: NoteEvent[]; length: number } {
  const notes: NoteEvent[] = [];
  let step = 0;
  for (const token of line.trim().split(/\s+/)) {
    const [name, lenText] = token.split('/');
    const len = Number(lenText);
    if (!Number.isFinite(len) || len <= 0) throw new Error(`Falsche Länge: ${token}`);
    if (name !== '.') notes.push({ step, len, midi: noteToMidi(name) });
    step += len;
  }
  return { notes, length: step };
}

/** Schlagzeug-Zeile (16 Zeichen pro Takt) umwandeln. */
export function parseDrums(bars: string[]): DrumEvent[] {
  const kinds: Record<string, DrumKind> = { k: 'kick', s: 'snare', h: 'hat' };
  const hits: DrumEvent[] = [];
  bars.forEach((bar, b) => {
    [...bar].forEach((c, i) => {
      if (kinds[c]) hits.push({ step: b * STEPS_PER_BAR + i, kind: kinds[c] });
    });
  });
  return hits;
}

/** Akkord als gebrochene Töne: `pattern` sind Positionen im Akkord, jede `len` Schritte lang, bis der Takt voll ist. */
function arp(chord: string[], pattern: number[], len: number): string {
  const out: string[] = [];
  for (let i = 0; i < STEPS_PER_BAR / len; i++) out.push(`${chord[pattern[i % pattern.length]]}/${len}`);
  return out.join(' ');
}

const repeat = (s: string, n: number) => Array.from({ length: n }, () => s);

// ---------- Lager: „Glühwürmchen-Ruh“ (ruhig, F-Dur) ----------

const CAMP_CHORDS: Record<string, string[]> = {
  F: ['F4', 'A4', 'C5'],
  Dm: ['D4', 'F4', 'A4'],
  Bb: ['Bb3', 'D4', 'F4'],
  C: ['C4', 'E4', 'G4'],
  Am: ['A3', 'C4', 'E4'],
  Gm: ['G3', 'Bb3', 'D4'],
};
const campArp = (name: string) => arp(CAMP_CHORDS[name], [0, 1, 2, 1], 2);

const CAMP_LEAD = [
  'C5/4 A4/2 C5/2 F5/6 E5/2',
  'D5/4 F5/2 E5/2 D5/4 A4/4',
  'Bb4/4 D5/2 C5/2 Bb4/4 A4/2 G4/2',
  'G4/6 A4/2 C5/8',
  'C5/4 A4/2 C5/2 F5/4 G5/4',
  'A5/6 G5/2 F5/4 D5/4',
  'D5/4 F5/4 E5/4 C5/4',
  'F5/12 ./4',
  'F5/4 D5/4 Bb4/4 D5/4',
  'E5/6 D5/2 C5/4 G4/4',
  'A4/4 C5/2 E5/2 A5/6 G5/2',
  'F5/4 E5/2 D5/2 A4/8',
  'Bb4/4 D5/2 G5/2 F5/4 D5/4',
  'E5/4 G5/4 C5/4 E5/4',
  'F5/6 C5/2 A4/4 C5/4',
  'G4/8 ./4 C5/2 E5/2',
];

const CAMP_HARMONY = [
  campArp('F'), campArp('Dm'), campArp('Bb'), campArp('C'),
  campArp('F'), campArp('Dm'), 'Bb3/2 D4/2 F4/2 D4/2 C4/2 E4/2 G4/2 E4/2', campArp('F'),
  campArp('Bb'), campArp('C'), campArp('Am'), campArp('Dm'),
  campArp('Gm'), campArp('C'), campArp('F'), campArp('C'),
];

const CAMP_BASS = [
  'F2/8 C3/8', 'D2/8 A2/8', 'Bb1/8 F2/8', 'C2/8 G2/8',
  'F2/8 C3/8', 'D2/8 A2/8', 'Bb1/8 C2/8', 'F2/16',
  'Bb1/8 F2/8', 'C2/8 G2/8', 'A1/8 E2/8', 'D2/8 A2/8',
  'G1/8 D2/8', 'C2/8 G2/8', 'F2/8 C3/8', 'C2/8 G2/4 E2/4',
];

// ---------- Welle: „Aufbruch in die Nacht“ (abenteuerlich, d-Moll) ----------

const WAVE_CHORDS: Record<string, string[]> = {
  Dm: ['D4', 'F4', 'A4', 'D5'],
  Bb: ['Bb3', 'D4', 'F4', 'Bb4'],
  C: ['C4', 'E4', 'G4', 'C5'],
  A: ['A3', 'C#4', 'E4', 'A4'],
  F: ['F4', 'A4', 'C5', 'F5'],
  Gm: ['G3', 'Bb3', 'D4', 'G4'],
};
const WAVE_ROOTS: Record<string, [string, string]> = {
  Dm: ['D2', 'D3'], Bb: ['Bb1', 'Bb2'], C: ['C2', 'C3'], A: ['A1', 'A2'], F: ['F2', 'F3'], Gm: ['G1', 'G2'],
};
const WAVE_PROGRESSION = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Bb', 'A', 'F', 'C', 'Bb', 'F', 'Gm', 'A', 'Dm', 'A'];

const WAVE_LEAD = [
  'D5/3 A4/1 D5/2 E5/2 F5/4 E5/2 D5/2',
  'A5/6 G5/2 F5/4 E5/4',
  'F5/3 D5/1 Bb4/4 C5/2 D5/2 F5/4',
  'E5/8 G5/4 E5/4',
  'D5/3 A4/1 D5/2 E5/2 F5/4 G5/2 A5/2',
  'D6/6 C6/2 A5/4 F5/4',
  'G5/3 F5/1 D5/4 Bb5/4 A5/2 G5/2',
  'A5/8 C#5/4 E5/4',
  'C6/4 A5/2 F5/2 C5/4 F5/4',
  'E5/4 G5/2 C6/2 G5/8',
  'F5/4 D5/2 F5/2 Bb5/4 A5/2 G5/2',
  'A5/12 ./4',
  'G5/3 A5/1 Bb5/4 D6/4 Bb5/4',
  'A5/3 G5/1 E5/4 C#5/4 E5/4',
  'D5/4 F5/4 A5/4 D6/4',
  'C#6/8 A5/4 E5/4',
];

const WAVE_DRUMS = [...repeat('k.h.s.h.k.khs.h.', 15), 's.s.s.ssk.s.ssss'];

function build(lines: string[]): NoteEvent[] {
  const notes: NoteEvent[] = [];
  lines.forEach((line, bar) => {
    for (const n of parseNotes(line).notes) notes.push({ ...n, step: n.step + bar * STEPS_PER_BAR });
  });
  return notes;
}

export const SONGS = {
  camp: {
    name: 'Glühwürmchen-Ruh',
    bpm: 84,
    bars: 16,
    tracks: [
      { instrument: 'lead', volume: 0.5, notes: build(CAMP_LEAD) },
      { instrument: 'harmony', volume: 0.22, notes: build(CAMP_HARMONY) },
      { instrument: 'bass', volume: 0.6, notes: build(CAMP_BASS) },
    ],
    drums: { volume: 0.25, hits: parseDrums(repeat('..h...h...h...h.', 16)) },
  },
  wave: {
    name: 'Aufbruch in die Nacht',
    bpm: 138,
    bars: 16,
    tracks: [
      { instrument: 'lead', volume: 0.55, notes: build(WAVE_LEAD) },
      { instrument: 'harmony', volume: 0.16, notes: build(WAVE_PROGRESSION.map((c) => arp(WAVE_CHORDS[c], [0, 1, 2, 3], 1))) },
      { instrument: 'bass', volume: 0.6, notes: build(WAVE_PROGRESSION.map((c) => repeat(`${WAVE_ROOTS[c][0]}/2 ${WAVE_ROOTS[c][1]}/2`, 4).join(' '))) },
    ],
    drums: { volume: 0.5, hits: parseDrums(WAVE_DRUMS) },
  },
} satisfies Record<string, Song>;

export type SongId = keyof typeof SONGS;

/** Für die Tests: Länge jeder Zeile in Schritten. */
export const SONG_SOURCES = {
  camp: [CAMP_LEAD, CAMP_HARMONY, CAMP_BASS],
  wave: [WAVE_LEAD],
};
