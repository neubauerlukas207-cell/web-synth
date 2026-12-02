/**
 * Rozdělí výstup AnalyserNode.getByteFrequencyData do `bars` sloupců s logaritmickým
 * rozestupem frekvencí (jako slyší ucho). Každý sloupec je maximum svých binů, 0–1.
 * Sousední pásma se nepřekrývají; jen v basech, kde je pásmo užší než jeden bin,
 * sdílí víc sloupců stejný bin.
 */
export function logBands(
  data: ArrayLike<number>,
  sampleRate: number,
  bars: number,
  minHz = 30,
  maxHz = 16000,
): number[] {
  const nyquist = sampleRate / 2
  const binHz = nyquist / data.length
  const top = Math.min(maxHz, nyquist)
  const result: number[] = []
  for (let b = 0; b < bars; b++) {
    const lo = minHz * Math.pow(top / minHz, b / bars)
    const hi = minHz * Math.pow(top / minHz, (b + 1) / bars)
    const from = Math.min(data.length - 1, Math.floor(lo / binHz))
    const to = Math.min(data.length - 1, Math.max(from, Math.floor(hi / binHz) - 1))
    let max = 0
    for (let i = from; i <= to; i++) max = Math.max(max, data[i] ?? 0)
    result.push(max / 255)
  }
  return result
}
