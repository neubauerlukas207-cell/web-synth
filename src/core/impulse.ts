/** Deterministický generátor náhodných čísel (mulberry32) – testy a stejný dozvuk při každém načtení. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Impulsní odezva pro ConvolverNode: stereo bílý šum s exponenciálně klesající obálkou.
 * Úroveň klesne o 60 dB (RT60) přesně za `seconds`, kanály mají nezávislý šum, takže
 * dozvuk zní široce. Krátký náběh na začátku odstraní lupnutí.
 */
export function generateImpulse(
  sampleRate: number,
  seconds: number,
  rng: () => number = mulberry32(1),
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = Math.max(1, Math.round(sampleRate * seconds))
  const fadeIn = Math.min(length, Math.round(sampleRate * 0.002))
  // e^(−k·T) = 10^(−3) → k = ln(1000) / T
  const k = Math.log(1000) / seconds
  const channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(length), new Float32Array(length)]
  for (const data of channels) {
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate
      const ramp = i < fadeIn ? i / fadeIn : 1
      data[i] = (rng() * 2 - 1) * Math.exp(-k * t) * ramp
    }
  }
  return channels
}
