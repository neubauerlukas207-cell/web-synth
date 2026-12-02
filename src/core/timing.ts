/** Počet kroků v patternu (šestnáctinové noty, jeden takt 4/4). */
export const STEPS = 16

export const MIN_BPM = 40
export const MAX_BPM = 240
/** Swing v procentech: 50 = rovně, 66 ≈ triolový feel, 75 = maximum (jako na MPC). */
export const MIN_SWING = 50
export const MAX_SWING = 75

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Délka jedné šestnáctiny v sekundách. */
export function stepDuration(bpm: number): number {
  return 60 / clamp(bpm, MIN_BPM, MAX_BPM) / 4
}

/**
 * O kolik se krok posune proti rovnému rastru.
 *
 * Šestnáctiny se berou po dvojicích (osmina). Sudý krok začíná dvojici a zůstává na místě,
 * lichý krok přijde v čase `2 * délka * swing%` od začátku dvojice. Při 50 % je to
 * přesně polovina (bez posunu), při 66,7 % triolová osmina.
 */
export function swingDelay(step: number, bpm: number, swingPercent: number): number {
  if (step % 2 === 0) return 0
  const ratio = clamp(swingPercent, MIN_SWING, MAX_SWING) / 100
  return (2 * ratio - 1) * stepDuration(bpm)
}

/** Čas začátku kroku od začátku taktu (už se swingem). */
export function stepOffset(step: number, bpm: number, swingPercent: number): number {
  return step * stepDuration(bpm) + swingDelay(step, bpm, swingPercent)
}

/**
 * Skutečná délka kroku se swingem – do začátku následujícího kroku.
 * Sudý krok se prodlouží přesně o tolik, o kolik se lichý zkrátí.
 */
export function stepLength(step: number, bpm: number, swingPercent: number): number {
  return stepOffset(step + 1, bpm, swingPercent) - stepOffset(step, bpm, swingPercent)
}

/** Délka taktu (16 kroků) v sekundách – swing ji nemění. */
export function barDuration(bpm: number): number {
  return STEPS * stepDuration(bpm)
}

/** Dělení pro tempově synchronizovaný delay. */
export const DELAY_DIVISIONS = [
  { label: '1/16', beats: 0.25 },
  { label: '1/8', beats: 0.5 },
  { label: '1/8.', beats: 0.75 },
  { label: '1/4', beats: 1 },
] as const

export function delaySeconds(division: number, bpm: number): number {
  const d = DELAY_DIVISIONS[clamp(Math.round(division), 0, DELAY_DIVISIONS.length - 1)]!
  return (60 / clamp(bpm, MIN_BPM, MAX_BPM)) * d.beats
}
