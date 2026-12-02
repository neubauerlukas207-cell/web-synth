type Attrs = Record<string, string | number | boolean | undefined>

/** Malý pomocník na tvorbu elementů – bez frameworku, ale čitelně. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue
    if (key === 'class') el.className = String(value)
    else el.setAttribute(key, value === true ? '' : String(value))
  }
  el.append(...children)
  return el
}

/** Najde element podle id a ověří jeho typ – překlep v HTML se projeví hned při startu. */
export function byId<T extends HTMLElement>(id: string, type: new () => T): T
export function byId(id: string): HTMLElement
export function byId(id: string, type: new () => HTMLElement = HTMLElement): HTMLElement {
  const el = document.getElementById(id)
  if (!(el instanceof type)) throw new Error(`chybí element #${id} (${type.name})`)
  return el
}
