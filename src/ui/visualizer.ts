import { logBands } from '../core/spectrum'

const BARS = 64

/** Spektrum a průběh vlny z AnalyserNode, kreslené do canvasu v každém snímku. */
export class Visualizer {
  private analyser: AnalyserNode | null = null
  private freq = new Uint8Array(0)
  private wave = new Uint8Array(0)

  constructor(
    private readonly spectrumCanvas: HTMLCanvasElement,
    private readonly waveCanvas: HTMLCanvasElement,
  ) {}

  attach(analyser: AnalyserNode): void {
    this.analyser = analyser
    this.freq = new Uint8Array(analyser.frequencyBinCount)
    this.wave = new Uint8Array(analyser.fftSize)
  }

  draw(): void {
    this.drawSpectrum()
    this.drawWave()
  }

  private prepare(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(canvas.clientWidth * dpr)
    const h = Math.round(canvas.clientHeight * dpr)
    if (w === 0 || h === 0) return null
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.clearRect(0, 0, w, h)
    return { ctx, w, h }
  }

  private drawSpectrum(): void {
    const c = this.prepare(this.spectrumCanvas)
    if (!c) return
    const { ctx, w, h } = c
    let bands = Array<number>(BARS).fill(0)
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freq)
      bands = logBands(this.freq, this.analyser.context.sampleRate, BARS)
    }
    const gap = Math.max(1, w / BARS / 5)
    const barW = w / BARS - gap
    const gradient = ctx.createLinearGradient(0, h, 0, 0)
    gradient.addColorStop(0, '#22d3ee')
    gradient.addColorStop(0.6, '#a78bfa')
    gradient.addColorStop(1, '#f472b6')
    ctx.fillStyle = gradient
    bands.forEach((v, i) => {
      const barH = Math.max(2, v * h)
      ctx.fillRect(i * (barW + gap), h - barH, barW, barH)
    })
  }

  private drawWave(): void {
    const c = this.prepare(this.waveCanvas)
    if (!c) return
    const { ctx, w, h } = c
    ctx.lineWidth = Math.max(1.5, w / 600)
    ctx.strokeStyle = '#34d399'
    ctx.beginPath()
    if (!this.analyser) {
      ctx.moveTo(0, h / 2)
      ctx.lineTo(w, h / 2)
    } else {
      this.analyser.getByteTimeDomainData(this.wave)
      // stabilní obraz: začneme na průchodu nulou směrem nahoru
      let start = 0
      for (let i = 1; i < this.wave.length / 2; i++) {
        if (this.wave[i - 1]! < 128 && this.wave[i]! >= 128) {
          start = i
          break
        }
      }
      const count = this.wave.length / 2
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1)) * w
        const y = (1 - this.wave[start + i]! / 255) * h
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    }
    ctx.stroke()
  }
}
