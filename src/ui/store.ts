import { clonePattern, type Pattern } from '../core/pattern'

type Listener = (pattern: Pattern) => void

/** Jediný zdroj pravdy pro UI: aktuální pattern a odběratelé změn. */
export class Store {
  private current: Pattern
  private readonly listeners: Listener[] = []

  constructor(initial: Pattern) {
    this.current = initial
  }

  get pattern(): Pattern {
    return this.current
  }

  /** Změna přes kopii – odběratelé dostanou vždy nový objekt. */
  update(change: (draft: Pattern) => void): void {
    const next = clonePattern(this.current)
    change(next)
    this.set(next)
  }

  set(pattern: Pattern): void {
    this.current = pattern
    for (const l of this.listeners) l(pattern)
  }

  subscribe(listener: Listener): void {
    this.listeners.push(listener)
  }
}
