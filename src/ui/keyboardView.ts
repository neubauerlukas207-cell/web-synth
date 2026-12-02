import { isBlackKey, noteName } from '../core/music'
import { h } from './dom'

const OCTAVES = 2

/** Klávesnice na obrazovce – hraje myší i dotykem a ukazuje klávesy stisknuté na počítači. */
export class KeyboardView {
  private readonly keys = new Map<number, HTMLElement>()
  private base = -1

  constructor(
    private readonly container: HTMLElement,
    private readonly onDown: (midi: number) => void,
    private readonly onUp: (midi: number) => void,
  ) {}

  /** Překreslí klávesy od zadaného C (po změně oktávy). */
  render(baseMidi: number): void {
    if (baseMidi === this.base) return
    this.base = baseMidi
    this.keys.clear()
    const wrap = h('div', { class: 'keys' })
    let white = 0
    for (let midi = baseMidi; midi <= baseMidi + OCTAVES * 12; midi++) {
      const black = isBlackKey(midi)
      const key = h('div', {
        class: black ? 'key black' : 'key white',
        role: 'button',
        'aria-label': noteName(midi),
        'data-midi': midi,
        style: black ? `left: calc(${white} * var(--white-w) - var(--black-w) / 2)` : undefined,
      })
      if (!black) {
        white++
        if (midi % 12 === 0) key.append(h('span', {}, noteName(midi)))
      }
      key.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        key.setPointerCapture(e.pointerId)
        this.onDown(midi)
      })
      const release = () => {
        if (key.classList.contains('active')) this.onUp(midi)
      }
      key.addEventListener('pointerup', release)
      key.addEventListener('pointercancel', release)
      this.keys.set(midi, key)
      wrap.append(key)
    }
    wrap.style.setProperty('--white-count', String(white))
    this.container.replaceChildren(wrap)
  }

  setActive(midi: number, active: boolean): void {
    this.keys.get(midi)?.classList.toggle('active', active)
  }
}
