import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDrums, emptyRoll, rollBaseMidi, type Pattern } from './pattern'
import { buildPreset } from './presets'
import { FakeClock, RecordingEngine } from './testing'
import { GATE, Transport, VELOCITY } from './transport'

let clock: FakeClock
let engine: RecordingEngine
let pattern: Pattern
let transport: Transport

beforeEach(() => {
  clock = new FakeClock()
  engine = new RecordingEngine(clock)
  pattern = { ...buildPreset('House'), bpm: 120, swing: 50, drums: emptyDrums(), roll: emptyRoll() }
  transport = new Transport(engine, () => pattern, clock)
})

const drums = () => engine.calls.filter((c) => c.kind === 'drum')
const notes = () => engine.calls.filter((c) => c.kind === 'note')

describe('Transport', () => {
  it('spouští bicí v krocích, kde jsou zapnuté, s hlasitostí podle akcentu', () => {
    pattern.drums[0] = [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    transport.play()
    clock.advance(1.9) // necelý takt
    const kicks = drums()
    expect(kicks.map((c) => c.id)).toEqual(['kick', 'kick', 'kick', 'kick'])
    expect(kicks.map((c) => c.velocity)).toEqual([VELOCITY[2], VELOCITY[1], VELOCITY[1], VELOCITY[1]])
    const start = 0.05
    kicks.forEach((c, i) => {
      expect(c.time).toBeCloseTo(start + i * 0.5, 9)
    })
  })

  it('hraje noty z rollu se správnou výškou a délkou', () => {
    pattern.rollOctave = 3
    pattern.roll[4]![2] = true
    pattern.roll[7]![2] = true
    pattern.swing = 75
    transport.play()
    clock.advance(0.5)
    const played = notes()
    const base = rollBaseMidi(pattern)
    expect(played.map((n) => n.midi)).toEqual([base + 4, base + 7])
    // sudý krok se swingem 75 % trvá 1,5 šestnáctiny
    for (const n of played) expect(n.duration).toBeCloseTo(0.125 * 1.5 * GATE, 9)
  })

  it('změna patternu za běhu se projeví v dalším taktu', () => {
    transport.play()
    clock.advance(1)
    expect(drums()).toHaveLength(0)
    pattern.drums[1]![0] = 1
    clock.advance(2)
    expect(drums().map((c) => c.id)).toEqual(['snare'])
  })

  it('stop umlčí hlasy a vyčistí ukazatel', () => {
    pattern.drums[3] = Array<0 | 1 | 2>(16).fill(1)
    transport.play()
    clock.advance(0.3)
    expect(transport.isPlaying).toBe(true)
    transport.stop()
    expect(transport.isPlaying).toBe(false)
    expect(engine.calls.at(-1)).toEqual({ kind: 'allNotesOff' })
    expect(transport.playhead.current(100)).toBeNull()
    const count = engine.calls.length
    clock.advance(1)
    expect(engine.calls.length).toBe(count)
  })

  it('ukazatel kroku sleduje zvukové hodiny', () => {
    transport.play()
    clock.advance(0.1)
    expect(transport.playhead.current(0.05)).toBe(0)
    clock.advance(0.2)
    expect(transport.playhead.current(0.3)).toBe(2)
  })
})
