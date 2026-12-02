import { describe, expect, it } from 'vitest'
import { BitReader, BitWriter, crc8, fromBase64Url, toBase64Url } from './bits'
import { mulberry32 } from './impulse'
import {
  decodePattern,
  DRUM_TRACKS,
  encodePattern,
  patternFromHash,
  patternToHash,
  ROLL_NOTES,
  type Pattern,
  type StepLevel,
} from './pattern'
import { PARAM_MAX, type FxParams, type SynthParams } from './params'
import { buildPreset, PATTERN_PRESET_NAMES } from './presets'
import { STEPS } from './timing'

function randomPattern(seed: number, density = 0.3): Pattern {
  const rnd = mulberry32(seed)
  const int = (max: number) => Math.floor(rnd() * (max + 1))
  const base = buildPreset('House')
  const synth = Object.fromEntries(Object.keys(base.synth).map((k) => [k, int(PARAM_MAX)])) as unknown as SynthParams
  synth.waveform = int(3)
  synth.lfoTarget = int(1)
  const fx = Object.fromEntries(Object.keys(base.fx).map((k) => [k, int(PARAM_MAX)])) as unknown as FxParams
  fx.delayDivision = int(3)
  return {
    bpm: 40 + int(200),
    swing: 50 + int(25),
    drums: DRUM_TRACKS.map(() => Array.from({ length: STEPS }, () => int(2) as StepLevel)),
    rollOctave: 1 + int(5),
    roll: Array.from({ length: ROLL_NOTES }, () => Array.from({ length: STEPS }, () => rnd() < density)),
    synth,
    fx,
  }
}

/** Zakóduje pozměněné bajty zpět i se správným CRC – testuje validaci obsahu, ne kontrolní součet. */
function withValidCrc(body: Uint8Array): string {
  const out = new Uint8Array(body.length + 1)
  out.set(body)
  out[body.length] = crc8(body)
  return toBase64Url(out)
}

function bodyOf(p: Pattern): Uint8Array {
  const bytes = fromBase64Url(encodePattern(p))!
  return bytes.slice(0, -1)
}

describe('bitový zápis', () => {
  it('zapíše a přečte pole různých šířek', () => {
    const w = new BitWriter()
    w.write(5, 3)
    w.write(0, 1)
    w.write(300, 9)
    w.write(1, 1)
    const r = new BitReader(w.toBytes())
    expect([r.read(3), r.read(1), r.read(9), r.read(1)]).toEqual([5, 0, 300, 1])
    expect(r.isCleanEnd()).toBe(true)
  })

  it('odmítne hodnotu, která se do šířky nevejde', () => {
    const w = new BitWriter()
    expect(() => {
      w.write(8, 3)
    }).toThrow(RangeError)
    expect(() => {
      w.write(-1, 3)
    }).toThrow(RangeError)
    expect(() => {
      w.write(1.5, 3)
    }).toThrow(RangeError)
  })

  it('čtení za koncem dat vyhodí chybu', () => {
    const r = new BitReader(Uint8Array.of(0xff))
    r.read(6)
    expect(() => r.read(3)).toThrow(RangeError)
  })

  it('CRC-8 odpovídá referenční hodnotě', () => {
    // standardní kontrolní hodnota CRC-8/SMBUS pro "123456789"
    expect(crc8(new TextEncoder().encode('123456789'))).toBe(0xf4)
  })

  it('base64url bez výplně a zpět', () => {
    for (let len = 0; len < 10; len++) {
      const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 97 + 250) & 0xff)
      const text = toBase64Url(bytes)
      expect(text).toMatch(/^[\w-]*$/)
      expect(fromBase64Url(text)).toEqual(bytes)
    }
    expect(fromBase64Url('ab+c')).toBeNull()
    expect(fromBase64Url('abcde')).toBeNull()
  })
})

describe('kódování patternu do URL', () => {
  it.each(PATTERN_PRESET_NAMES)('předvolba „%s“ projde tam a zpět beze změny', (name) => {
    const p = buildPreset(name)
    expect(decodePattern(encodePattern(p))).toEqual(p)
  })

  it('200 náhodných patternů projde tam a zpět beze změny', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const p = randomPattern(seed, (seed % 5) / 4)
      expect(decodePattern(encodePattern(p))).toEqual(p)
    }
  })

  it('krajní hodnoty: prázdný i úplně plný roll, min a max tempo', () => {
    const empty = { ...randomPattern(7, 0), bpm: 40, swing: 50, rollOctave: 1 }
    const full = { ...randomPattern(8, 1), bpm: 240, swing: 75, rollOctave: 6 }
    expect(decodePattern(encodePattern(empty))).toEqual(empty)
    expect(decodePattern(encodePattern(full))).toEqual(full)
  })

  it('výsledek je bezpečný do URL a rozumně krátký', () => {
    const text = encodePattern(buildPreset('Arpeggio'))
    expect(text).toMatch(/^[\w-]+$/)
    expect(text.length).toBeLessThan(120)
  })

  it('každá změna kroku změní kód', () => {
    const p = buildPreset('House')
    const codes = new Set<string>([encodePattern(p)])
    for (let s = 0; s < STEPS; s++) {
      const q = buildPreset('House')
      q.drums[5]![s] = 1
      codes.add(encodePattern(q))
    }
    expect(codes.size).toBe(STEPS + 1)
  })

  it('hash má prefix #p= a jiný hash ignoruje', () => {
    const p = buildPreset('Techno')
    const hash = patternToHash(p)
    expect(hash.startsWith('#p=')).toBe(true)
    expect(patternFromHash(hash)).toEqual(p)
    expect(patternFromHash('#neco')).toBeNull()
    expect(patternFromHash('')).toBeNull()
  })
})

describe('dekódování poškozeného vstupu', () => {
  const valid = encodePattern(buildPreset('Boom bap'))

  it('nesmyslný text, prázdný řetězec a znaky mimo base64url', () => {
    expect(decodePattern('')).toBeNull()
    expect(decodePattern('A')).toBeNull()
    expect(decodePattern('tohle-neni-pattern')).toBeNull()
    expect(decodePattern(valid + '!')).toBeNull()
  })

  it('useknutý odkaz', () => {
    for (let cut = 1; cut < valid.length; cut += 7) expect(decodePattern(valid.slice(0, cut))).toBeNull()
  })

  it('jakýkoli převrácený bit odhalí CRC', () => {
    const bytes = fromBase64Url(valid)!
    for (let bit = 0; bit < bytes.length * 8; bit++) {
      const copy = bytes.slice()
      copy[bit >> 3]! ^= 0x80 >> (bit & 7)
      expect(decodePattern(toBase64Url(copy))).toBeNull()
    }
  })

  it('neznámá verze formátu', () => {
    const body = bodyOf(buildPreset('House'))
    body[0] = 2
    expect(decodePattern(withValidCrc(body))).toBeNull()
  })

  it('tempo mimo rozsah i se správným CRC', () => {
    const body = bodyOf(buildPreset('House'))
    body[1] = 201 // 40 + 201 = 241 BPM
    expect(decodePattern(withValidCrc(body))).toBeNull()
  })

  it('nadbytečné bajty na konci', () => {
    const body = bodyOf(buildPreset('House'))
    const longer = new Uint8Array(body.length + 1)
    longer.set(body)
    expect(decodePattern(withValidCrc(longer))).toBeNull()
  })

  it('nenulová výplň posledního bajtu', () => {
    const body = bodyOf(buildPreset('House'))
    body[body.length - 1]! |= 0x01
    // výplň má aspoň jeden bit jen tehdy, když data nekončí přesně na hranici bajtu
    expect(decodePattern(withValidCrc(body))).toBeNull()
  })
})
