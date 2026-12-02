const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'] as const

/** Frekvence MIDI noty v rovnoměrně temperovaném ladění, A4 (69) = 440 Hz. */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

/** Název noty v české notaci (H místo B), C4 = 60. */
export function noteName(midi: number): string {
  const name = NAMES[((midi % 12) + 12) % 12]!
  return `${name}${Math.floor(midi / 12) - 1}`
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12)
}

/**
 * Mapování fyzických kláves (KeyboardEvent.code) na půltóny od C.
 * Používá se `code`, ne `key`, takže rozložení funguje stejně na QWERTY i české QWERTZ.
 * Spodní řada bílých kláves A S D F G H J K L, černé nad nimi W E T Z/Y U O P.
 */
export const KEY_TO_SEMITONE: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
}

export const OCTAVE_DOWN_KEY = 'KeyZ'
export const OCTAVE_UP_KEY = 'KeyX'

export function keyToMidi(code: string, baseMidi: number): number | null {
  const semitone = KEY_TO_SEMITONE[code]
  return semitone === undefined ? null : baseMidi + semitone
}
