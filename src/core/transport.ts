import type { AudioEngine } from './engine'
import { DRUM_TRACKS, rollBaseMidi, ROLL_NOTES, type Pattern } from './pattern'
import { Scheduler, StepQueue, type ScheduledStep, type Timer } from './scheduler'

/** Hlasitost úderu podle úrovně kroku. */
export const VELOCITY = { 1: 0.7, 2: 1 } as const

/** Nota v rollu zní 90 % délky kroku – mezi opakovanými notami zůstane slyšitelná mezera. */
export const GATE = 0.9

/**
 * Přehrávání patternu: plánovač vybírá časy kroků a transport k nim spouští bicí a noty.
 * Pattern se čte při každém kroku, takže změny v mřížce se projeví hned v dalším průchodu.
 */
export class Transport {
  private readonly scheduler: Scheduler
  readonly playhead = new StepQueue()

  constructor(
    private readonly engine: AudioEngine,
    private readonly getPattern: () => Pattern,
    timer: Timer,
  ) {
    this.scheduler = new Scheduler({
      clock: { now: () => engine.now() },
      timer,
      getTempo: () => {
        const p = getPattern()
        return { bpm: p.bpm, swing: p.swing }
      },
      onStep: (s) => {
        this.playStep(s)
      },
    })
  }

  get isPlaying(): boolean {
    return this.scheduler.isRunning
  }

  play(): void {
    this.scheduler.start()
  }

  stop(): void {
    this.scheduler.stop()
    this.playhead.clear()
    this.engine.allNotesOff()
  }

  /** Volá časovač; vystavené kvůli testům. */
  tick(): void {
    this.scheduler.tick()
  }

  private playStep({ step, time, duration }: ScheduledStep): void {
    const pattern = this.getPattern()
    DRUM_TRACKS.forEach((track, i) => {
      const level = pattern.drums[i]?.[step] ?? 0
      if (level > 0) this.engine.triggerDrum(track.id, time, VELOCITY[level as 1 | 2])
    })
    const base = rollBaseMidi(pattern)
    for (let pitch = 0; pitch < ROLL_NOTES; pitch++) {
      if (pattern.roll[pitch]?.[step]) {
        this.engine.playNote(base + pitch, time, duration * GATE, 0.8)
      }
    }
    this.playhead.push(step, time)
  }
}
