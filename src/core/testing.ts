import type { AudioEngine } from './engine'
import type { DrumId } from './pattern'
import type { Clock, Timer } from './scheduler'

/** Ruční hodiny a časovač pro testy – čas se posouvá jen explicitně. */
export class FakeClock implements Clock, Timer {
  time = 0
  callback: (() => void) | null = null
  intervalMs = 0

  now(): number {
    return this.time
  }

  start(callback: () => void, intervalMs: number): void {
    this.callback = callback
    this.intervalMs = intervalMs
  }

  stop(): void {
    this.callback = null
  }

  /** Posune čas po krocích intervalu časovače a pokaždé ho „probudí“. */
  advance(seconds: number): void {
    const end = this.time + seconds
    const step = this.intervalMs / 1000 || seconds
    while (this.time + step <= end + 1e-12) {
      this.time += step
      this.callback?.()
    }
    this.time = end
  }
}

export type EngineCall =
  | { kind: 'drum'; id: DrumId; time: number; velocity: number }
  | { kind: 'note'; midi: number; time: number; duration: number; velocity: number }
  | { kind: 'allNotesOff' }

/** Falešné zvukové jádro, které si jen zapisuje volání. */
export class RecordingEngine implements AudioEngine {
  readonly calls: EngineCall[] = []

  constructor(private readonly clock: Clock) {}

  now(): number {
    return this.clock.now()
  }

  triggerDrum(id: DrumId, time: number, velocity: number): void {
    this.calls.push({ kind: 'drum', id, time, velocity })
  }

  playNote(midi: number, time: number, duration: number, velocity: number): void {
    this.calls.push({ kind: 'note', midi, time, duration, velocity })
  }

  noteOn(): void {}
  noteOff(): void {}

  allNotesOff(): void {
    this.calls.push({ kind: 'allNotesOff' })
  }

  setSynthParams(): void {}
  setFxParams(): void {}
}
