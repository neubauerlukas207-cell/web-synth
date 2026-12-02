import { DRUM_TRACKS, emptyRoll, ROLL_NOTES, type Pattern, type StepLevel } from './pattern'
import { FX_SPECS, SYNTH_SPECS, toRaw, WAVEFORMS, type FxParams, type SynthParams, type Waveform } from './params'
import { STEPS } from './timing'

/** Zápis kroků: `.` = nic, `x` = úder, `X` = akcent. */
export function parseSteps(text: string): StepLevel[] {
  const clean = text.replace(/\s|\|/g, '')
  if (clean.length !== STEPS) throw new Error(`pattern musí mít ${STEPS} kroků: "${text}"`)
  return Array.from(clean, (c) => (c === 'X' ? 2 : c === 'x' ? 1 : 0))
}

export function formatSteps(steps: readonly StepLevel[]): string {
  return steps.map((s) => (s === 2 ? 'X' : s === 1 ? 'x' : '.')).join('')
}

function synth(
  waveform: Waveform,
  values: { [K in keyof typeof SYNTH_SPECS]: number },
  lfoTarget: 'cutoff' | 'pitch' = 'cutoff',
): SynthParams {
  const raw = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, toRaw(SYNTH_SPECS[k as keyof typeof SYNTH_SPECS], v)]),
  ) as Omit<SynthParams, 'waveform' | 'lfoTarget'>
  return { ...raw, waveform: WAVEFORMS.indexOf(waveform), lfoTarget: lfoTarget === 'cutoff' ? 0 : 1 }
}

function fx(delayDivision: number, values: { [K in keyof typeof FX_SPECS]: number }): FxParams {
  const raw = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, toRaw(FX_SPECS[k as keyof typeof FX_SPECS], v)]),
  ) as Omit<FxParams, 'delayDivision'>
  return { ...raw, delayDivision }
}

export const SYNTH_PRESETS: Record<string, SynthParams> = {
  'Acid basa': synth('sawtooth', {
    detune: 0, cutoff: 380, resonance: 14, attack: 0.003, decay: 0.18, sustain: 0.15, release: 0.08,
    filterEnv: 0.75, lfoRate: 0.3, lfoDepth: 0, volume: 0.7,
  }),
  'Plochý pad': synth('sawtooth', {
    detune: 18, cutoff: 1400, resonance: 1.2, attack: 0.6, decay: 1.2, sustain: 0.8, release: 1.8,
    filterEnv: 0.2, lfoRate: 0.25, lfoDepth: 0.35, volume: 0.45,
  }),
  'Square lead': synth('square', {
    detune: 7, cutoff: 3200, resonance: 3, attack: 0.01, decay: 0.3, sustain: 0.6, release: 0.25,
    filterEnv: 0.3, lfoRate: 5.5, lfoDepth: 0.25, volume: 0.45,
  }, 'pitch'),
  'Pluck': synth('triangle', {
    detune: 4, cutoff: 2400, resonance: 4, attack: 0.003, decay: 0.25, sustain: 0, release: 0.3,
    filterEnv: 0.55, lfoRate: 1, lfoDepth: 0, volume: 0.65,
  }),
}

interface PatternPreset {
  bpm: number
  swing: number
  drums: Partial<Record<(typeof DRUM_TRACKS)[number]['id'], string>>
  rollOctave: number
  /** [krok, výška v půltónech od spodního C] */
  notes: [number, number][]
  synth: keyof typeof SYNTH_PRESETS
  fx: FxParams
}

const PRESET_DEFS: Record<string, PatternPreset> = {
  'House': {
    bpm: 124,
    swing: 54,
    drums: {
      kick: 'X...x...X...x...',
      clap: '....x.......x...',
      closedHat: '..x...x...x...xx',
      openHat: '......x.......x.',
    },
    rollOctave: 2,
    notes: [[0, 0], [3, 12], [6, 0], [8, 3], [10, 15], [11, 3], [14, 5]],
    synth: 'Acid basa',
    fx: fx(2, { delayFeedback: 0.35, delayMix: 0.2, reverbMix: 0.15, reverbDecay: 1.5 }),
  },
  'Boom bap': {
    bpm: 88,
    swing: 62,
    drums: {
      kick: 'X......x..X.....',
      snare: '....X.......X...',
      closedHat: 'x.x.x.x.x.x.x.xX',
      tom: '..............x.',
    },
    rollOctave: 3,
    notes: [[0, 9], [0, 12], [0, 16], [8, 7], [8, 11], [8, 14]],
    synth: 'Plochý pad',
    fx: fx(1, { delayFeedback: 0.25, delayMix: 0.1, reverbMix: 0.35, reverbDecay: 2.5 }),
  },
  'Techno': {
    bpm: 132,
    swing: 50,
    drums: {
      kick: 'X...X...X...X...',
      snare: '............x...',
      closedHat: 'x.xxx.xxx.xxx.xx',
      openHat: '..x...x...x...x.',
      clap: '....x.......x..x',
    },
    rollOctave: 2,
    notes: [[0, 0], [2, 0], [4, 12], [7, 0], [9, 10], [12, 0], [14, 7]],
    synth: 'Acid basa',
    fx: fx(2, { delayFeedback: 0.5, delayMix: 0.25, reverbMix: 0.2, reverbDecay: 1.8 }),
  },
  'Arpeggio': {
    bpm: 110,
    swing: 58,
    drums: {
      kick: 'X.....x...X.....',
      snare: '....X.......X...',
      closedHat: 'xxxxxxxxxxxxxxxx',
    },
    rollOctave: 3,
    notes: [[0, 0], [1, 4], [2, 7], [3, 12], [4, 7], [5, 4], [6, 0], [7, 4], [8, 5], [9, 9], [10, 12], [11, 17], [12, 12], [13, 9], [14, 5], [15, 9]],
    synth: 'Pluck',
    fx: fx(2, { delayFeedback: 0.45, delayMix: 0.3, reverbMix: 0.3, reverbDecay: 2.2 }),
  },
}

export const PATTERN_PRESET_NAMES = Object.keys(PRESET_DEFS)
export const DEFAULT_PRESET = 'House'

export function buildPreset(name: string): Pattern {
  const def = PRESET_DEFS[name] ?? PRESET_DEFS[DEFAULT_PRESET]!
  const roll = emptyRoll()
  for (const [step, pitch] of def.notes) {
    if (pitch < ROLL_NOTES) roll[pitch]![step] = true
  }
  return {
    bpm: def.bpm,
    swing: def.swing,
    drums: DRUM_TRACKS.map((t) => (def.drums[t.id] ? parseSteps(def.drums[t.id]!) : parseSteps('.'.repeat(STEPS)))),
    rollOctave: def.rollOctave,
    roll,
    synth: { ...SYNTH_PRESETS[def.synth]! },
    fx: { ...def.fx },
  }
}
