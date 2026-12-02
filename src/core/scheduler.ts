import { STEPS, stepDuration, swingDelay } from './timing'

/** Zdroj času v sekundách – v prohlížeči AudioContext.currentTime. */
export interface Clock {
  now(): number
}

/** Periodický časovač – v prohlížeči setInterval, v testech ruční. */
export interface Timer {
  start(callback: () => void, intervalMs: number): void
  stop(): void
}

export interface Tempo {
  bpm: number
  swing: number
}

export interface ScheduledStep {
  /** Index kroku v taktu 0–15. */
  step: number
  /** Kolikátý takt od startu. */
  bar: number
  /** Přesný čas v sekundách na hodinách `Clock`, už se swingem. */
  time: number
  /** Do začátku následujícího kroku (bez swingu jde o šestnáctinu). */
  duration: number
}

export interface SchedulerOptions {
  clock: Clock
  timer: Timer
  getTempo: () => Tempo
  onStep: (step: ScheduledStep) => void
  /** Jak často se plánovač probouzí (ms). */
  lookaheadMs?: number
  /** Jak daleko dopředu se noty naplánují (s). Musí pokrýt zpoždění časovače. */
  scheduleAheadSec?: number
}

/**
 * Lookahead plánovač podle „A Tale of Two Clocks“.
 *
 * JavaScriptový časovač je nepřesný (desítky ms, v pozadí i sekundy), zvukové hodiny jsou
 * přesné na vzorek. Plánovač se proto často probouzí a vždy naplánuje všechny kroky,
 * které začnou v nejbližších `scheduleAheadSec` sekundách – s přesným časem pro Web Audio.
 *
 * Čas se počítá na rovném rastru (`gridTime`), swing se přičítá až k výslednému času.
 * Změna tempa za běhu tak platí od dalšího kroku a nevznikne skok ani mezera.
 */
export class Scheduler {
  private readonly lookaheadMs: number
  private readonly scheduleAheadSec: number
  private running = false
  private gridTime = 0
  private counter = 0

  constructor(private readonly opts: SchedulerOptions) {
    this.lookaheadMs = opts.lookaheadMs ?? 25
    this.scheduleAheadSec = opts.scheduleAheadSec ?? 0.1
  }

  get isRunning(): boolean {
    return this.running
  }

  /** Spustí přehrávání od kroku 0; první krok zazní za `startDelay` sekund. */
  start(startDelay = 0.05): void {
    if (this.running) return
    this.running = true
    this.counter = 0
    this.gridTime = this.opts.clock.now() + startDelay
    this.tick()
    this.opts.timer.start(() => {
      this.tick()
    }, this.lookaheadMs)
  }

  stop(): void {
    if (!this.running) return
    this.running = false
    this.opts.timer.stop()
  }

  /** Jeden průchod plánovače – volá ho časovač, testy ho volají přímo. */
  tick(): void {
    if (!this.running) return
    const now = this.opts.clock.now()

    // Časovač stál (karta v pozadí, zamrzlé vlákno): kroky zpožděné víc než o okno
    // plánování přeskočíme, místo abychom je všechny naráz vystřelili. Rytmus zůstane
    // zarovnaný na rastr. Mírně zpožděný krok se ještě zahraje (Web Audio ho pustí hned).
    while (this.gridTime < now - this.scheduleAheadSec) {
      this.gridTime += stepDuration(this.opts.getTempo().bpm)
      this.counter++
    }

    const horizon = now + this.scheduleAheadSec
    while (this.gridTime < horizon) {
      const { bpm, swing } = this.opts.getTempo()
      const step = this.counter % STEPS
      const dur = stepDuration(bpm)
      const delay = swingDelay(step, bpm, swing)
      const nextDelay = swingDelay(step + 1, bpm, swing)
      this.opts.onStep({
        step,
        bar: Math.floor(this.counter / STEPS),
        time: this.gridTime + delay,
        duration: dur + nextDelay - delay,
      })
      this.gridTime += dur
      this.counter++
    }
  }
}

/**
 * Fronta naplánovaných kroků pro vykreslení ukazatele. Zvuk je naplánovaný dopředu,
 * takže UI musí zvýraznit krok až ve chvíli, kdy opravdu zazní.
 */
export class StepQueue {
  private queue: { step: number; time: number }[] = []

  push(step: number, time: number): void {
    this.queue.push({ step, time })
  }

  /** Vrátí poslední krok, jehož čas už nastal (nebo null), a starší záznamy zahodí. */
  current(now: number): number | null {
    let latest: number | null = null
    while (this.queue.length > 0 && this.queue[0]!.time <= now) {
      latest = this.queue.shift()!.step
    }
    return latest
  }

  clear(): void {
    this.queue = []
  }
}
