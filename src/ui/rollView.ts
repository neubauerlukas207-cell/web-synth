import { isBlackKey, noteName } from '../core/music'
import { rollBaseMidi, ROLL_NOTES, type Pattern } from '../core/pattern'
import { STEPS } from '../core/timing'
import { h } from './dom'
import type { Store } from './store'

/** Klavírní roll: dvě oktávy × 16 kroků, nahoře nejvyšší tón. */
export class RollView {
  private readonly cells: HTMLButtonElement[][] = []
  private readonly labels: HTMLElement[] = []
  private playhead = -1

  constructor(
    container: HTMLElement,
    private readonly store: Store,
    private readonly onPreview: (midi: number) => void,
  ) {
    const grid = h('div', { class: 'roll-grid', role: 'grid', 'aria-label': 'Klavírní roll' })
    for (let row = 0; row < ROLL_NOTES; row++) {
      const pitch = ROLL_NOTES - 1 - row
      const label = h('div', { class: 'roll-label' })
      this.labels[pitch] = label
      grid.append(label)
      const cells: HTMLButtonElement[] = []
      for (let s = 0; s < STEPS; s++) {
        const cell = h('button', {
          class: `cell${s % 4 === 0 ? ' beat' : ''}`,
          type: 'button',
          'aria-pressed': 'false',
          'data-pitch': pitch,
          'data-step': s,
        })
        cell.addEventListener('click', () => {
          this.toggle(pitch, s)
        })
        cells.push(cell)
        grid.append(cell)
      }
      this.cells[pitch] = cells
    }
    container.append(grid)
  }

  private toggle(pitch: number, step: number): void {
    const on = !this.store.pattern.roll[pitch]?.[step]
    this.store.update((p) => {
      p.roll[pitch]![step] = on
    })
    if (on) this.onPreview(rollBaseMidi(this.store.pattern) + pitch)
  }

  render(pattern: Pattern): void {
    const base = rollBaseMidi(pattern)
    for (let pitch = 0; pitch < ROLL_NOTES; pitch++) {
      const midi = base + pitch
      const name = noteName(midi)
      const black = isBlackKey(midi)
      const label = this.labels[pitch]!
      label.textContent = name
      label.classList.toggle('black', black)
      this.cells[pitch]!.forEach((cell, s) => {
        const on = pattern.roll[pitch]?.[s] ?? false
        cell.classList.toggle('on', on)
        cell.classList.toggle('black', black)
        cell.setAttribute('aria-pressed', String(on))
        cell.setAttribute('aria-label', `${name}, krok ${s + 1}`)
      })
    }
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
