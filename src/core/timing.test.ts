import { describe, expect, it } from 'vitest'
import { barDuration, delaySeconds, STEPS, stepDuration, stepLength, stepOffset, swingDelay } from './timing'

describe('stepDuration', () => {
  it('šestnáctina při 120 BPM trvá 125 ms', () => {
    expect(stepDuration(120)).toBeCloseTo(0.125, 12)
  })

  it('tempo mimo rozsah se ořízne na 40–240 BPM', () => {
    expect(stepDuration(10)).toBe(stepDuration(40))
    expect(stepDuration(999)).toBe(stepDuration(240))
  })
})

describe('swing', () => {
  it('při 50 % se nic neposouvá', () => {
    for (let s = 0; s < STEPS; s++) expect(swingDelay(s, 120, 50)).toBe(0)
  })

  it('posouvá jen liché kroky', () => {
    expect(swingDelay(0, 120, 70)).toBe(0)
    expect(swingDelay(2, 120, 70)).toBe(0)
    expect(swingDelay(1, 120, 70)).toBeGreaterThan(0)
    expect(swingDelay(15, 120, 70)).toBeCloseTo(swingDelay(1, 120, 70), 12)
  })

  it('při 2/3 dopadne lichý krok na triolovou osminu', () => {
    const eighth = 2 * stepDuration(100)
    const triplet = (100 * 2) / 3
    expect(stepOffset(1, 100, triplet)).toBeCloseTo((2 / 3) * eighth, 12)
    expect(stepOffset(3, 100, triplet) - stepOffset(2, 100, triplet)).toBeCloseTo((2 / 3) * eighth, 12)
  })

  it('při 75 % je lichý krok posunutý o polovinu šestnáctiny', () => {
    expect(swingDelay(1, 120, 75)).toBeCloseTo(0.0625, 12)
  })

  it('hodnotu mimo 50–75 % ořízne', () => {
    expect(swingDelay(1, 120, 99)).toBe(swingDelay(1, 120, 75))
    expect(swingDelay(1, 120, 0)).toBe(0)
  })

  it('nemění délku taktu: součet délek kroků = takt', () => {
    for (const swing of [50, 58, 66, 75]) {
      let total = 0
      for (let s = 0; s < STEPS; s++) total += stepLength(s, 128, swing)
      expect(total).toBeCloseTo(barDuration(128), 12)
    }
  })

  it('sudý krok se prodlouží přesně o tolik, o kolik se lichý zkrátí', () => {
    const d = stepDuration(90)
    const even = stepLength(0, 90, 62)
    const odd = stepLength(1, 90, 62)
    expect(even + odd).toBeCloseTo(2 * d, 12)
    expect(even).toBeCloseTo(2 * d * 0.62, 12)
    expect(odd).toBeCloseTo(2 * d * 0.38, 12)
  })

  it('kroky jdou se swingem pořád popořadě', () => {
    for (let s = 0; s < STEPS; s++) expect(stepOffset(s + 1, 140, 75)).toBeGreaterThan(stepOffset(s, 140, 75))
  })
})

describe('delaySeconds', () => {
  it('počítá délku dělení z tempa', () => {
    expect(delaySeconds(3, 120)).toBeCloseTo(0.5, 12) // čtvrťová
    expect(delaySeconds(1, 120)).toBeCloseTo(0.25, 12) // osminová
    expect(delaySeconds(2, 120)).toBeCloseTo(0.375, 12) // osminová s tečkou
  })

  it('neznámé dělení ořízne na platný rozsah', () => {
    expect(delaySeconds(-1, 120)).toBe(delaySeconds(0, 120))
    expect(delaySeconds(9, 120)).toBe(delaySeconds(3, 120))
  })
})
