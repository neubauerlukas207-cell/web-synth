import { beforeEach, describe, expect, it } from 'vitest'
import { Scheduler, StepQueue, type ScheduledStep, type Tempo } from './scheduler'
import { FakeClock } from './testing'
import { stepDuration, swingDelay } from './timing'

let clock: FakeClock
let tempo: Tempo
let steps: ScheduledStep[]
let scheduler: Scheduler

beforeEach(() => {
  clock = new FakeClock()
  clock.time = 10
  tempo = { bpm: 120, swing: 50 }
  steps = []
  scheduler = new Scheduler({
    clock,
    timer: clock,
    getTempo: () => tempo,
    onStep: (s) => steps.push(s),
    lookaheadMs: 25,
    scheduleAheadSec: 0.1,
  })
})

describe('Scheduler', () => {
  it('první krok naplánuje se zpožděním startu a hned při startu', () => {
    scheduler.start(0.05)
    expect(steps[0]).toEqual({ step: 0, bar: 0, time: 10.05, duration: 0.125 })
    expect(clock.intervalMs).toBe(25)
  })

  it('plánuje jen kroky uvnitř okna lookahead', () => {
    scheduler.start(0.05)
    // okno [10, 10.1] obsahuje jen krok v 10.05; další je v 10.175
    expect(steps.map((s) => s.step)).toEqual([0])
    clock.advance(0.1)
    expect(steps.map((s) => s.step)).toEqual([0, 1])
    for (const s of steps) expect(s.time).toBeLessThanOrEqual(clock.time + 0.1 + 1e-9)
  })

  it('kroky jdou bez mezer a bez duplicit, v přesném rastru', () => {
    scheduler.start(0)
    clock.advance(4.0) // dva takty při 120 BPM
    const idx = steps.map((s) => s.step)
    expect(idx.slice(0, 18)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1])
    steps.forEach((s, i) => {
      expect(s.time).toBeCloseTo(10 + i * 0.125, 9)
      expect(s.bar).toBe(Math.floor(i / 16))
    })
  })

  it('každý krok je naplánovaný dřív, než má zaznít', () => {
    const plannedAt: number[] = []
    scheduler = new Scheduler({
      clock,
      timer: clock,
      getTempo: () => tempo,
      onStep: (s) => {
        plannedAt.push(clock.now())
        steps.push(s)
      },
    })
    scheduler.start(0.05)
    clock.advance(3)
    steps.forEach((s, i) => {
      expect(s.time).toBeGreaterThanOrEqual(plannedAt[i]!)
    })
  })

  it('swing posune liché kroky a délky na sebe navazují', () => {
    tempo = { bpm: 100, swing: 66 }
    scheduler.start(0)
    clock.advance(2)
    const d = stepDuration(100)
    for (const s of steps.slice(0, 16)) {
      expect(s.time).toBeCloseTo(10 + s.step * d + swingDelay(s.step, 100, 66), 9)
    }
    for (let i = 0; i + 1 < steps.length; i++) {
      expect(steps[i]!.time + steps[i]!.duration).toBeCloseTo(steps[i + 1]!.time, 9)
    }
  })

  it('změna tempa za běhu platí od dalšího kroku bez skoku', () => {
    scheduler.start(0)
    clock.advance(0.5)
    const before = steps.length
    const last = steps[before - 1]!
    tempo = { bpm: 60, swing: 50 }
    clock.advance(1)
    const next = steps[before]!
    // poslední krok ve starém tempu trval 125 ms, nové kroky 250 ms
    expect(next.time).toBeCloseTo(last.time + 0.125, 9)
    expect(steps[before + 1]!.time - next.time).toBeCloseTo(0.25, 9)
    expect(next.step).toBe((last.step + 1) % 16)
  })

  it('po zaseknutí časovače zmeškané kroky přeskočí místo dávky naráz', () => {
    scheduler.start(0)
    clock.advance(0.2)
    const before = steps.length
    clock.time += 2 // karta byla 2 s v pozadí
    scheduler.tick()
    const burst = steps.slice(before)
    // naplánuje se jen to, co padne do okna od teď – ne 16 zmeškaných kroků
    expect(burst.length).toBeLessThanOrEqual(2)
    for (const s of burst) expect(s.time).toBeGreaterThanOrEqual(clock.time - 0.1)
    // rytmus zůstal v rastru a počítadlo kroků pokračuje správně
    for (const s of burst) {
      const n = Math.round((s.time - 10) / 0.125)
      expect(s.time).toBeCloseTo(10 + n * 0.125, 9)
      expect(s.step).toBe(n % 16)
    }
  })

  it('stop zastaví plánování a start začne znovu od kroku 0', () => {
    scheduler.start(0)
    clock.advance(0.6)
    scheduler.stop()
    expect(scheduler.isRunning).toBe(false)
    const count = steps.length
    clock.advance(1)
    scheduler.tick()
    expect(steps.length).toBe(count)

    scheduler.start(0)
    expect(steps[count]).toMatchObject({ step: 0, bar: 0 })
  })

  it('opakovaný start nic nerozbije', () => {
    scheduler.start(0)
    const count = steps.length
    scheduler.start(0)
    expect(steps.length).toBe(count)
  })
})

describe('StepQueue', () => {
  it('vrací krok až ve chvíli, kdy zazní', () => {
    const q = new StepQueue()
    q.push(0, 1.0)
    q.push(1, 1.125)
    q.push(2, 1.25)
    expect(q.current(0.99)).toBeNull()
    expect(q.current(1.0)).toBe(0)
    expect(q.current(1.1)).toBeNull()
    // přeskočený snímek: vrátí poslední už znějící krok
    expect(q.current(1.3)).toBe(2)
    expect(q.current(5)).toBeNull()
  })

  it('clear zahodí naplánované kroky', () => {
    const q = new StepQueue()
    q.push(3, 1)
    q.clear()
    expect(q.current(2)).toBeNull()
  })
})
