import { BitReader, BitWriter, crc8, fromBase64Url, toBase64Url } from './bits'
import { DELAY_DIVISIONS, MAX_BPM, MAX_SWING, MIN_BPM, MIN_SWING, STEPS } from './timing'
import { LFO_TARGETS, PARAM_MAX, WAVEFORMS, type FxParams, type SynthParams } from './params'

export const DRUM_TRACKS = [
  { id: 'kick', label: 'Kopák' },
  { id: 'snare', label: 'Virbl' },
  { id: 'clap', label: 'Tlesk' },
  { id: 'closedHat', label: 'Hi-hat' },
  { id: 'openHat', label: 'Otevřený hat' },
  { id: 'tom', label: 'Tom' },
] as const

export type DrumId = (typeof DRUM_TRACKS)[number]['id']

/** 0 = vypnuto, 1 = úder, 2 = akcent. */
export type StepLevel = 0 | 1 | 2

/** Klavírní roll má dvě oktávy od zvoleného C. */
export const ROLL_NOTES = 24
export const MIN_ROLL_OCTAVE = 1
export const MAX_ROLL_OCTAVE = 6

export interface Pattern {
  bpm: number
  swing: number
  /** drums[stopa][krok] */
  drums: StepLevel[][]
  /** Oktáva spodního C klavírního rollu (3 → C3 = MIDI 48). */
  rollOctave: number
  /** roll[výška od spodního C][krok] */
  roll: boolean[][]
  synth: SynthParams
  fx: FxParams
}

export function rollBaseMidi(pattern: Pick<Pattern, 'rollOctave'>): number {
  return (pattern.rollOctave + 1) * 12
}

export function emptyDrums(): StepLevel[][] {
  return DRUM_TRACKS.map(() => Array<StepLevel>(STEPS).fill(0))
}

export function emptyRoll(): boolean[][] {
  return Array.from({ length: ROLL_NOTES }, () => Array<boolean>(STEPS).fill(false))
}

export function clonePattern(p: Pattern): Pattern {
  return {
    ...p,
    drums: p.drums.map((row) => [...row]),
    roll: p.roll.map((row) => [...row]),
    synth: { ...p.synth },
    fx: { ...p.fx },
  }
}

// ---------------------------------------------------------------------------
// Kódování do URL
//
// Binární formát (verze 1), čísla jsou zapsaná po bitech bez zarovnání:
//   verze 8 | bpm−40 8 | swing−50 5 | bicí 6×16×2 | oktáva rollu 3
//   počet not 9 | noty (krok 4, výška 5)* | syntezátor | efekty | výplň do bajtu | CRC-8
// Celý vzor se tak vejde zhruba do 70 bajtů, v base64url ≈ 95 znaků.
// ---------------------------------------------------------------------------

export const FORMAT_VERSION = 1

const SYNTH_FIELDS: readonly { key: keyof SynthParams; bits: number; max: number }[] = [
  { key: 'waveform', bits: 2, max: WAVEFORMS.length - 1 },
  { key: 'detune', bits: 7, max: PARAM_MAX },
  { key: 'cutoff', bits: 7, max: PARAM_MAX },
  { key: 'resonance', bits: 7, max: PARAM_MAX },
  { key: 'attack', bits: 7, max: PARAM_MAX },
  { key: 'decay', bits: 7, max: PARAM_MAX },
  { key: 'sustain', bits: 7, max: PARAM_MAX },
  { key: 'release', bits: 7, max: PARAM_MAX },
  { key: 'filterEnv', bits: 7, max: PARAM_MAX },
  { key: 'lfoRate', bits: 7, max: PARAM_MAX },
  { key: 'lfoDepth', bits: 7, max: PARAM_MAX },
  { key: 'lfoTarget', bits: 1, max: LFO_TARGETS.length - 1 },
  { key: 'volume', bits: 7, max: PARAM_MAX },
]

const FX_FIELDS: readonly { key: keyof FxParams; bits: number; max: number }[] = [
  { key: 'delayDivision', bits: 2, max: DELAY_DIVISIONS.length - 1 },
  { key: 'delayFeedback', bits: 7, max: PARAM_MAX },
  { key: 'delayMix', bits: 7, max: PARAM_MAX },
  { key: 'reverbMix', bits: 7, max: PARAM_MAX },
  { key: 'reverbDecay', bits: 7, max: PARAM_MAX },
]

export function encodePattern(p: Pattern): string {
  const w = new BitWriter()
  w.write(FORMAT_VERSION, 8)
  w.write(p.bpm - MIN_BPM, 8)
  w.write(p.swing - MIN_SWING, 5)
  for (const row of p.drums) for (const level of row) w.write(level, 2)
  w.write(p.rollOctave, 3)

  const notes: [number, number][] = []
  for (let step = 0; step < STEPS; step++) {
    for (let pitch = 0; pitch < ROLL_NOTES; pitch++) if (p.roll[pitch]?.[step]) notes.push([step, pitch])
  }
  w.write(notes.length, 9)
  for (const [step, pitch] of notes) {
    w.write(step, 4)
    w.write(pitch, 5)
  }

  for (const f of SYNTH_FIELDS) w.write(p.synth[f.key], f.bits)
  for (const f of FX_FIELDS) w.write(p.fx[f.key], f.bits)

  const body = w.toBytes()
  const out = new Uint8Array(body.length + 1)
  out.set(body)
  out[body.length] = crc8(body)
  return toBase64Url(out)
}

/** Dekóduje vzor z URL. Poškozený, useknutý nebo neznámý vstup vrátí `null`, nikdy nevyhodí výjimku. */
export function decodePattern(text: string): Pattern | null {
  const bytes = fromBase64Url(text)
  if (!bytes || bytes.length < 2) return null
  const body = bytes.subarray(0, bytes.length - 1)
  if (crc8(body) !== bytes[bytes.length - 1]) return null

  const r = new BitReader(body)
  const inRange = (value: number, max: number) => {
    if (value > max) throw new RangeError('hodnota mimo rozsah')
    return value
  }
  try {
    if (r.read(8) !== FORMAT_VERSION) return null
    const bpm = inRange(r.read(8), MAX_BPM - MIN_BPM) + MIN_BPM
    const swing = inRange(r.read(5), MAX_SWING - MIN_SWING) + MIN_SWING
    const drums = DRUM_TRACKS.map(() =>
      Array.from({ length: STEPS }, () => inRange(r.read(2), 2) as StepLevel),
    )
    const rollOctave = r.read(3)
    if (rollOctave < MIN_ROLL_OCTAVE || rollOctave > MAX_ROLL_OCTAVE) return null

    const roll = emptyRoll()
    const count = inRange(r.read(9), STEPS * ROLL_NOTES)
    for (let i = 0; i < count; i++) {
      const step = r.read(4)
      const pitch = inRange(r.read(5), ROLL_NOTES - 1)
      roll[pitch]![step] = true
    }

    const synth = {} as SynthParams
    for (const f of SYNTH_FIELDS) synth[f.key] = inRange(r.read(f.bits), f.max)
    const fx = {} as FxParams
    for (const f of FX_FIELDS) fx[f.key] = inRange(r.read(f.bits), f.max)

    if (!r.isCleanEnd()) return null
    return { bpm, swing, drums, rollOctave, roll, synth, fx }
  } catch {
    return null
  }
}

const HASH_PREFIX = '#p='

export function patternToHash(p: Pattern): string {
  return HASH_PREFIX + encodePattern(p)
}

export function patternFromHash(hash: string): Pattern | null {
  return hash.startsWith(HASH_PREFIX) ? decodePattern(hash.slice(HASH_PREFIX.length)) : null
}
