/** Zápis celých čísel s libovolnou šířkou v bitech (od nejvyššího bitu). */
export class BitWriter {
  private readonly bytes: number[] = []
  private bitPos = 0

  write(value: number, bits: number): void {
    if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits) {
      throw new RangeError(`hodnota ${value} se nevejde do ${bits} bitů`)
    }
    for (let i = bits - 1; i >= 0; i--) {
      const bit = Math.floor(value / 2 ** i) % 2
      const byteIndex = this.bitPos >> 3
      if (byteIndex === this.bytes.length) this.bytes.push(0)
      if (bit) this.bytes[byteIndex]! |= 0x80 >> (this.bitPos & 7)
      this.bitPos++
    }
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.bytes)
  }
}

export class BitReader {
  private bitPos = 0

  constructor(private readonly bytes: Uint8Array) {}

  read(bits: number): number {
    let value = 0
    for (let i = 0; i < bits; i++) {
      const byteIndex = this.bitPos >> 3
      if (byteIndex >= this.bytes.length) throw new RangeError('konec dat')
      const bit = (this.bytes[byteIndex]! >> (7 - (this.bitPos & 7))) & 1
      value = value * 2 + bit
      this.bitPos++
    }
    return value
  }

  /** Zbytek posledního bajtu musí být nulová výplň a za ní už nic. */
  isCleanEnd(): boolean {
    const remaining = this.bytes.length * 8 - this.bitPos
    if (remaining >= 8) return false
    return remaining === 0 || this.read(remaining) === 0
  }
}

/** CRC-8 (polynom 0x07) – odhalí překlepy a useknuté odkazy. */
export function crc8(data: Uint8Array): number {
  let crc = 0
  for (const byte of data) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff
  }
  return crc
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    return Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}
