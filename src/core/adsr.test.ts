import { describe, expect, it } from 'vitest'
import {
  envelopeLevel,
  heldLevel,
  MIN_SEGMENT,
  noteEvents,
  noteOffEvents,
  noteOnEvents,
  type Envelope,
  type ParamEvent,
} from './adsr'

const env: Envelope = { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.4 }

/** Přehraje události tak, jak by je provedl AudioParam (set = skok, linear = rampa k hodnotě). */
function evaluate(events: ParamEvent[], t: number): number {
  let value = 0
  let prev = { time: -Infinity, value: 0 }
  for (const e of events) {
    if (t < e.time) {
      if (e.type === 'linear') return prev.value + ((e.value - prev.value) * (t - prev.time)) / (e.time - prev.time)
      return value
    }
    value = e.value
    prev = { time: e.time, value: e.value }
  }
  return value
}

describe('heldLevel', () => {
  it('attack lineárně stoupá na vrchol', () => {
    expect(heldLevel(env, 0)).toBe(0)
    expect(heldLevel(env, 0.05)).toBeCloseTo(0.5, 12)
    expect(heldLevel(env, 0.1)).toBeCloseTo(1, 12)
  })

  it('decay klesá k sustainu a pak drží', () => {
    expect(heldLevel(env, 0.2)).toBeCloseTo(0.75, 12)
    expect(heldLevel(env, 0.3)).toBeCloseTo(0.5, 12)
    expect(heldLevel(env, 10)).toBeCloseTo(0.5, 12)
  })

  it('škáluje se vrcholem (velocity)', () => {
    expect(heldLevel(env, 0.05, 0.4)).toBeCloseTo(0.2, 12)
    expect(heldLevel(env, 5, 0.4)).toBeCloseTo(0.2, 12)
  })

  it('nulový attack nahradí minimem, aby nelupalo', () => {
    const sharp = { ...env, attack: 0 }
    expect(heldLevel(sharp, MIN_SEGMENT / 2)).toBeCloseTo(0.5, 12)
  })

  it('sustain mimo 0–1 ořízne', () => {
    expect(heldLevel({ ...env, sustain: 3 }, 5)).toBe(1)
    expect(heldLevel({ ...env, sustain: -1 }, 5)).toBe(0)
  })
})

describe('envelopeLevel s releasem', () => {
  it('release začne z aktuální úrovně i uprostřed attacku', () => {
    // puštěno v 50 ms, kdy je úroveň 0,5 – žádný skok na sustain ani na vrchol
    expect(envelopeLevel(env, 0.05, 0.05)).toBeCloseTo(0.5, 12)
    expect(envelopeLevel(env, 0.25, 0.05)).toBeCloseTo(0.25, 12)
    expect(envelopeLevel(env, 0.45, 0.05)).toBe(0)
  })

  it('release ze sustainu klesá lineárně a pak je ticho', () => {
    expect(envelopeLevel(env, 0.7, 0.5)).toBeCloseTo(0.25, 12)
    expect(envelopeLevel(env, 0.9, 0.5)).toBe(0)
    expect(envelopeLevel(env, 5, 0.5)).toBe(0)
  })

  it('bez releasu odpovídá držené klávese', () => {
    for (const t of [0.01, 0.1, 0.17, 2]) expect(envelopeLevel(env, t, null)).toBe(heldLevel(env, t))
  })
})

describe('události pro AudioParam', () => {
  it('noteOn: nula, vrchol po attacku, sustain po decayi', () => {
    expect(noteOnEvents(env, 2, 0.8)).toEqual([
      { type: 'set', time: 2, value: 0 },
      { type: 'linear', time: 2.1, value: 0.8 },
      { type: 'linear', time: expect.closeTo(2.3, 12) as number, value: 0.4 },
    ])
  })

  it('noteOff během attacku navazuje spočtenou úrovní', () => {
    const { events, end } = noteOffEvents(env, 1, 1.025)
    expect(events[0]).toEqual({ type: 'set', time: 1.025, value: expect.closeTo(0.25, 12) as number })
    expect(events[1]).toEqual({ type: 'linear', time: expect.closeTo(1.425, 12) as number, value: 0 })
    expect(end).toBeCloseTo(1.425, 12)
  })

  it('noteOff před začátkem noty se posune na její začátek', () => {
    const { events } = noteOffEvents(env, 3, 2)
    expect(events[0]).toEqual({ type: 'set', time: 3, value: 0 })
  })

  // Nejdůležitější vlastnost: naplánovaná křivka musí v každém okamžiku odpovídat modelu.
  for (const duration of [0.02, 0.1, 0.15, 0.3, 1.2]) {
    it(`noteEvents odpovídá modelu obálky (délka noty ${duration} s)`, () => {
      const start = 5
      const { events, end } = noteEvents(env, start, duration, 0.9)
      expect(end).toBeCloseTo(start + duration + env.release, 12)
      for (let t = start; t <= end + 0.05; t += 0.0037) {
        expect(evaluate(events, t)).toBeCloseTo(envelopeLevel(env, t - start, duration, 0.9), 9)
      }
      // časy událostí neklesají – jinak by je Web Audio odmítlo
      for (let i = 1; i < events.length; i++) expect(events[i]!.time).toBeGreaterThanOrEqual(events[i - 1]!.time)
    })
  }
})
