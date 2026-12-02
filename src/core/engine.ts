import type { DrumId } from './pattern'
import type { FxParams, SynthParams } from './params'

/**
 * Rozhraní zvukového jádra. Logika sekvenceru s ním mluví jen přes tyto metody,
 * takže ji jde testovat v Node bez prohlížeče (s falešnou implementací).
 */
export interface AudioEngine {
  /** Aktuální čas zvukových hodin v sekundách. */
  now(): number
  triggerDrum(id: DrumId, time: number, velocity: number): void
  /** Naplánovaná nota se známou délkou (sekvencer). */
  playNote(midi: number, time: number, duration: number, velocity: number): void
  /** Živé hraní z klávesnice – nota zní, dokud nepřijde noteOff. */
  noteOn(midi: number, velocity: number): void
  noteOff(midi: number): void
  /** Okamžitě umlčí všechny hlasy (stop). */
  allNotesOff(): void
  setSynthParams(params: SynthParams): void
  setFxParams(params: FxParams, bpm: number): void
}
