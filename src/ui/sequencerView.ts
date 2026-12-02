import { DRUM_TRACKS, type Pattern, type StepLevel } from '../core/pattern'
import { STEPS } from '../core/timing'
import { h } from './dom'
import type { Store } from './store'

/** Mřížka bicích: řádek = nástroj, sloupec = šestnáctina. */
export class SequencerView {
  private readonly cells: HTMLButtonElement[][] = []
  private playhead = -1

  constructor(
    container: HTMLElement,
    private readonly store: Store,
    private readonly onPreview: (track: number) => void,
  ) {
    const grid = h('div', { class: 'drum-grid', role: 'grid', 'aria-label': 'Krokový sekvencer bicích' })
    DRUM_TRACKS.forEach((track, t) => {
      const row: HTMLButtonElement[] = []
      const label = h('button', { class: `track-label track-${track.id}`, type: 'button', title: 'Přehrát zvuk' }, track.label)
      label.addEventListener('click', () => {
        onPreview(t)
      })
      grid.append(label)
      for (let s = 0; s < STEPS; s++) {
        const cell = h('button', {
          class: `step track-${track.id}${s % 4 === 0 ? ' beat' : ''}`,
          type: 'button',
          'aria-label': `${track.label}, krok ${s + 1}`,
          'aria-pressed': 'false',
          'data-track': track.id,
          'data-step': s,
        })
        cell.addEventListener('click', (e) => {
          this.toggle(t, s, e.shiftKey)
        })
        cell.addEventListener('contextmenu', (e) => {
          e.preventDefault()
          this.toggle(t, s, true)
        })
        row.push(cell)
        grid.append(cell)
      }
      this.cells.push(row)
    })
    container.append(grid)
  }

  /** Klik: zapnout/vypnout. Shift+klik nebo pravé tlačítko: akcent. */
  private toggle(track: number, step: number, accent: boolean): void {
    const current = this.store.pattern.drums[track]?.[step] ?? 0
    const next: StepLevel = accent ? (current === 2 ? 1 : 2) : current === 0 ? 1 : 0
    this.store.update((p) => {
      p.drums[track]![step] = next
    })
    if (next > 0) this.onPreview(track)
  }

  render(pattern: Pattern): void {
    this.cells.forEach((row, t) => {
      row.forEach((cell, s) => {
        const level = pattern.drums[t]?.[s] ?? 0
        cell.classList.toggle('on', level > 0)
        cell.classList.toggle('accent', level === 2)
        cell.setAttribute('aria-pressed', String(level > 0))
      })
    })
  }

  setPlayhead(step: number): void {
    if (step === this.playhead) return
    for (const row of this.cells) {
      row[this.playhead]?.classList.remove('playing')
      row[step]?.classList.add('playing')
    }
    this.playhead = step
  }
}
