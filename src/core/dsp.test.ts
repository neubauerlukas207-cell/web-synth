import { describe, expect, it } from 'vitest'
import { generateImpulse, mulberry32 } from './impulse'
import { isBlackKey, keyToMidi, midiToFreq, noteName } from './music'
import { FX_SPECS, PARAM_MAX, SYNTH_SPECS, toRaw, toValue, type ParamSpec } from './params'
import { logBands } from './spectrum'

function rms(data: Float32Array, from: number, to: number): number {
  let sum = 0
  for (let i = from; i < to; i++) sum += data[i]! ** 2
  return Math.sqrt(sum / (to - from))
}

describe('impulsní odezva reverbu', () => {
  const rate = 8000
  const [left, right] = generateImpulse(rate, 2, mulberry32(42))

  it('má délku podle doby dozvuku a dva kanály', () => {
    expect(left.length).toBe(16000)
    expect(right.length).toBe(16000)
  })

  it('útlum odpovídá RT60: za dobu dozvuku klesne o 60 dB', () => {
    const start = rms(left, 100, 900)
    const end = rms(left, 15000, 16000)
    const db = 20 * Math.log10(end / start)
    expect(db).toBeLessThan(-50)
    expect(db).toBeGreaterThan(-70)
    // v polovině je zhruba −30 dB
    const mid = 20 * Math.log10(rms(left, 7600, 8400) / start)
    expect(mid).toBeGreaterThan(-36)
    expect(mid).toBeLessThan(-24)
  })

  it('kanály jsou nekorelované (široké stereo) a začínají tichem', () => {
    let corr = 0
    for (let i = 0; i < 4000; i++) corr += left[i]! * right[i]!
    expect(Math.abs(corr / 4000)).toBeLessThan(0.02)
    expect(left[0]).toBe(0)
  })

  it('se stejným semínkem je stejná', () => {
    const [a] = generateImpulse(rate, 0.5, mulberry32(7))
    const [b] = generateImpulse(rate, 0.5, mulberry32(7))
    expect(a).toEqual(b)
  })
})

describe('logaritmické pásmo spektra', () => {
  it('špička kolem 1 kHz padne právě do jednoho pásma, které ji obsahuje', () => {
    const sampleRate = 48000
    const binHz = 24000 / 1024 // 23,4 Hz
    const bin = Math.round(1000 / binHz)
    const data = new Uint8Array(1024)
    data[bin] = 255
    const bars = logBands(data, sampleRate, 32, 30, 16000)
    expect(bars.filter((v) => v > 0)).toHaveLength(1)
    const hot = bars.findIndex((v) => v === 1)
    const lo = 30 * Math.pow(16000 / 30, hot / 32)
    const hi = 30 * Math.pow(16000 / 30, (hot + 1) / 32)
    // frekvenční rozsah binu [bin·binHz, (bin+1)·binHz) se s pásmem překrývá
    expect(lo).toBeLessThan((bin + 1) * binHz)
    expect(hi).toBeGreaterThan(bin * binHz)
  })

  it('vrací požadovaný počet hodnot 0–1 i pro ticho', () => {
    const bars = logBands(new Uint8Array(1024), 44100, 64)
    expect(bars).toHaveLength(64)
    expect(bars.every((v) => v === 0)).toBe(true)
  })

  it('každé pásmo bere maximum ze svých binů', () => {
    const data = Uint8Array.from({ length: 512 }, (_, i) => i % 256)
    const bars = logBands(data, 44100, 8)
    for (const v of bars) expect(v).toBeGreaterThanOrEqual(0)
    expect(Math.max(...bars)).toBeCloseTo(1, 9)
  })
})

describe('noty a klávesnice', () => {
  it('ladění A4 = 440 Hz, oktáva = dvojnásobek', () => {
    expect(midiToFreq(69)).toBe(440)
    expect(midiToFreq(81)).toBeCloseTo(880, 9)
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3)
  })

  it('české názvy not s H', () => {
    expect(noteName(60)).toBe('C4')
    expect(noteName(59)).toBe('H3')
    expect(noteName(70)).toBe('A#4')
    expect(noteName(0)).toBe('C-1')
  })

  it('černé klávesy', () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([false, true, false, true, false, false, true])
  })

  it('fyzické klávesy na noty', () => {
    expect(keyToMidi('KeyA', 60)).toBe(60)
    expect(keyToMidi('KeyW', 60)).toBe(61)
    expect(keyToMidi('KeyK', 60)).toBe(72)
    expect(keyToMidi('KeyQ', 60)).toBeNull()
  })
})

describe('parametry 0–127', () => {
  const specs: [string, ParamSpec][] = [...Object.entries(SYNTH_SPECS), ...Object.entries(FX_SPECS)]

  it.each(specs)('%s: krajní hodnoty odpovídají rozsahu', (_, spec) => {
    expect(toValue(spec, 0)).toBeCloseTo(spec.min, 9)
    expect(toValue(spec, PARAM_MAX)).toBeCloseTo(spec.max, 9)
  })

  it.each(specs)('%s: převod tam a zpět je přesný pro všech 128 hodnot', (_, spec) => {
    for (let raw = 0; raw <= PARAM_MAX; raw++) expect(toRaw(spec, toValue(spec, raw))).toBe(raw)
  })

  it('logaritmická křivka má uprostřed geometrický průměr', () => {
    const spec = SYNTH_SPECS.cutoff
    expect(toValue(spec, PARAM_MAX / 2)).toBeCloseTo(Math.sqrt(spec.min * spec.max), 6)
  })

  it('hodnoty mimo rozsah se oříznou', () => {
    expect(toValue(SYNTH_SPECS.sustain, 500)).toBe(1)
    expect(toRaw(SYNTH_SPECS.cutoff, 1)).toBe(0)
    expect(toRaw(SYNTH_SPECS.cutoff, 1e9)).toBe(PARAM_MAX)
  })
})
