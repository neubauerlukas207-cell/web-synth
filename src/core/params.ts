import type { Envelope } from './adsr'

/**
 * Spojité parametry se ukládají jako celé číslo 0–127 (jako MIDI CC na hardwarových
 * syntezátorech). Díky tomu je kódování do URL bezeztrátové a teprve audio vrstva
 * je převádí na fyzikální jednotky – lineárně nebo logaritmicky.
 */
export const PARAM_MAX = 127

export const WAVEFORMS = ['sawtooth', 'square', 'triangle', 'sine'] as const
export type Waveform = (typeof WAVEFORMS)[number]

export const LFO_TARGETS = ['cutoff', 'pitch'] as const
export type LfoTarget = (typeof LFO_TARGETS)[number]

export interface SynthParams {
  waveform: number
  detune: number
  cutoff: number
  resonance: number
  attack: number
  decay: number
  sustain: number
  release: number
  filterEnv: number
  lfoRate: number
  lfoDepth: number
  lfoTarget: number
  volume: number
}

export interface FxParams {
  delayDivision: number
  delayFeedback: number
  delayMix: number
  reverbMix: number
  reverbDecay: number
}

type Curve = 'lin' | 'log'

export interface ParamSpec {
  label: string
  min: number
  max: number
  curve: Curve
  format: (value: number) => string
}

const ms = (s: number) => (s < 1 ? `${Math.round(s * 1000)} ms` : `${s.toFixed(2)} s`)
const pct = (v: number) => `${Math.round(v * 100)} %`
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${v < 10 ? v.toFixed(1) : Math.round(v)} Hz`)

/** Popis spojitých parametrů syntezátoru – podle něj se generují i posuvníky v UI. */
export const SYNTH_SPECS = {
  detune: { label: 'Rozladění', min: 0, max: 50, curve: 'lin', format: (v) => `${Math.round(v)} ct` },
  cutoff: { label: 'Filtr', min: 40, max: 16000, curve: 'log', format: hz },
  resonance: { label: 'Rezonance', min: 0.5, max: 24, curve: 'log', format: (v) => `Q ${v.toFixed(1)}` },
  attack: { label: 'Attack', min: 0.003, max: 4, curve: 'log', format: ms },
  decay: { label: 'Decay', min: 0.01, max: 4, curve: 'log', format: ms },
  sustain: { label: 'Sustain', min: 0, max: 1, curve: 'lin', format: pct },
  release: { label: 'Release', min: 0.01, max: 6, curve: 'log', format: ms },
  filterEnv: { label: 'Obálka filtru', min: 0, max: 1, curve: 'lin', format: pct },
  lfoRate: { label: 'LFO rychlost', min: 0.1, max: 20, curve: 'log', format: hz },
  lfoDepth: { label: 'LFO hloubka', min: 0, max: 1, curve: 'lin', format: pct },
  volume: { label: 'Hlasitost', min: 0, max: 1, curve: 'lin', format: pct },
} satisfies Record<string, ParamSpec>

export const FX_SPECS = {
  delayFeedback: { label: 'Zpětná vazba', min: 0, max: 0.9, curve: 'lin', format: pct },
  delayMix: { label: 'Delay mix', min: 0, max: 1, curve: 'lin', format: pct },
  reverbMix: { label: 'Reverb mix', min: 0, max: 1, curve: 'lin', format: pct },
  reverbDecay: { label: 'Délka dozvuku', min: 0.4, max: 6, curve: 'log', format: (v) => `${v.toFixed(1)} s` },
} satisfies Record<string, ParamSpec>

export type SynthSpecKey = keyof typeof SYNTH_SPECS
export type FxSpecKey = keyof typeof FX_SPECS

/** Převod 0–127 na hodnotu v jednotkách parametru. */
export function toValue(spec: ParamSpec, raw: number): number {
  const t = Math.min(PARAM_MAX, Math.max(0, raw)) / PARAM_MAX
  if (spec.curve === 'log') return spec.min * Math.pow(spec.max / spec.min, t)
  return spec.min + (spec.max - spec.min) * t
}

/** Opačný převod – nejbližší celé číslo 0–127. */
export function toRaw(spec: ParamSpec, value: number): number {
  const v = Math.min(spec.max, Math.max(spec.min, value))
  const t = spec.curve === 'log' ? Math.log(v / spec.min) / Math.log(spec.max / spec.min) : (v - spec.min) / (spec.max - spec.min)
  return Math.round(t * PARAM_MAX)
}

export function synthValue(params: SynthParams, key: SynthSpecKey): number {
  return toValue(SYNTH_SPECS[key], params[key])
}

export function fxValue(params: FxParams, key: FxSpecKey): number {
  return toValue(FX_SPECS[key], params[key])
}

export function synthEnvelope(params: SynthParams): Envelope {
  return {
    attack: synthValue(params, 'attack'),
    decay: synthValue(params, 'decay'),
    sustain: synthValue(params, 'sustain'),
    release: synthValue(params, 'release'),
  }
}

export function waveformOf(params: SynthParams): Waveform {
  return WAVEFORMS[params.waveform] ?? 'sawtooth'
}

export function lfoTargetOf(params: SynthParams): LfoTarget {
  return LFO_TARGETS[params.lfoTarget] ?? 'cutoff'
}
