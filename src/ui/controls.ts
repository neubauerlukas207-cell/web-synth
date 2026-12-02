import { DELAY_DIVISIONS } from '../core/timing'
import {
  FX_SPECS,
  LFO_TARGETS,
  PARAM_MAX,
  SYNTH_SPECS,
  toValue,
  WAVEFORMS,
  type FxParams,
  type ParamSpec,
  type SynthParams,
} from '../core/params'
import type { Pattern } from '../core/pattern'
import { SYNTH_PRESETS } from '../core/presets'
import { h } from './dom'
import type { Store } from './store'

const WAVE_LABELS: Record<(typeof WAVEFORMS)[number], string> = {
  sawtooth: 'Pila',
  square: 'Obdélník',
  triangle: 'Trojúhelník',
  sine: 'Sinus',
}
const LFO_LABELS: Record<(typeof LFO_TARGETS)[number], string> = { cutoff: 'Filtr', pitch: 'Výška (vibrato)' }

interface Binding {
  update(pattern: Pattern): void
}

function slider(
  id: string,
  spec: ParamSpec,
  read: (p: Pattern) => number,
  write: (p: Pattern, raw: number) => void,
  store: Store,
): { el: HTMLElement; binding: Binding } {
  const input = h('input', { type: 'range', id, min: 0, max: PARAM_MAX, step: 1 })
  const output = h('output', { for: id })
  input.addEventListener('input', () => {
    store.update((p) => {
      write(p, Number(input.value))
    })
  })
  const el = h('div', { class: 'control' }, h('label', { for: id }, spec.label), input, output)
  return {
    el,
    binding: {
      update(p) {
        const raw = read(p)
        if (Number(input.value) !== raw) input.value = String(raw)
        output.textContent = spec.format(toValue(spec, raw))
      },
    },
  }
}

function select(
  id: string,
  label: string,
  options: readonly string[],
  read: (p: Pattern) => number,
  write: (p: Pattern, index: number) => void,
  store: Store,
): { el: HTMLElement; binding: Binding } {
  const input = h('select', { id }, ...options.map((o, i) => h('option', { value: i }, o)))
  input.addEventListener('change', () => {
    store.update((p) => {
      write(p, Number(input.value))
    })
  })
  const el = h('div', { class: 'control' }, h('label', { for: id }, label), input)
  return {
    el,
    binding: {
      update(p) {
        input.value = String(read(p))
      },
    },
  }
}

/** Panel syntezátoru a efektů – posuvníky se generují z popisu parametrů. */
export class ControlsView {
  private readonly bindings: Binding[] = []

  constructor(synthEl: HTMLElement, fxEl: HTMLElement, store: Store) {
    const add = (parent: HTMLElement, c: { el: HTMLElement; binding: Binding }) => {
      parent.append(c.el)
      this.bindings.push(c.binding)
    }

    const presetSelect = h(
      'select',
      { id: 'synth-preset', 'aria-label': 'Předvolba zvuku' },
      h('option', { value: '' }, 'Předvolba zvuku…'),
      ...Object.keys(SYNTH_PRESETS).map((name) => h('option', { value: name }, name)),
    )
    presetSelect.addEventListener('change', () => {
      const preset = SYNTH_PRESETS[presetSelect.value]
      if (preset) store.update((p) => (p.synth = { ...preset }))
      presetSelect.value = ''
    })
    synthEl.querySelector('.panel-head')?.append(presetSelect)

    const groups = {
      osc: h('div', { class: 'group' }, h('h3', {}, 'Oscilátory')),
      filter: h('div', { class: 'group' }, h('h3', {}, 'Filtr')),
      env: h('div', { class: 'group' }, h('h3', {}, 'Obálka ADSR')),
      lfo: h('div', { class: 'group' }, h('h3', {}, 'LFO')),
    }
    synthEl.append(h('div', { class: 'groups' }, ...Object.values(groups)))

    add(
      groups.osc,
      select('waveform', 'Tvar vlny', WAVEFORMS.map((w) => WAVE_LABELS[w]), (p) => p.synth.waveform, (p, i) => (p.synth.waveform = i), store),
    )
    const synthSlider = (group: HTMLElement, key: keyof typeof SYNTH_SPECS & keyof SynthParams) => {
      add(group, slider(`synth-${key}`, SYNTH_SPECS[key], (p) => p.synth[key], (p, v) => (p.synth[key] = v), store))
    }
    synthSlider(groups.osc, 'detune')
    synthSlider(groups.osc, 'volume')
    synthSlider(groups.filter, 'cutoff')
    synthSlider(groups.filter, 'resonance')
    synthSlider(groups.filter, 'filterEnv')
    synthSlider(groups.env, 'attack')
    synthSlider(groups.env, 'decay')
    synthSlider(groups.env, 'sustain')
    synthSlider(groups.env, 'release')
    add(
      groups.lfo,
      select('lfo-target', 'Cíl', LFO_TARGETS.map((t) => LFO_LABELS[t]), (p) => p.synth.lfoTarget, (p, i) => (p.synth.lfoTarget = i), store),
    )
    synthSlider(groups.lfo, 'lfoRate')
    synthSlider(groups.lfo, 'lfoDepth')

    const delay = h('div', { class: 'group' }, h('h3', {}, 'Delay'))
    const reverb = h('div', { class: 'group' }, h('h3', {}, 'Reverb'))
    fxEl.append(h('div', { class: 'groups' }, delay, reverb))
    add(
      delay,
      select('delay-division', 'Délka', DELAY_DIVISIONS.map((d) => d.label), (p) => p.fx.delayDivision, (p, i) => (p.fx.delayDivision = i), store),
    )
    const fxSlider = (group: HTMLElement, key: keyof typeof FX_SPECS & keyof FxParams) => {
      add(group, slider(`fx-${key}`, FX_SPECS[key], (p) => p.fx[key], (p, v) => (p.fx[key] = v), store))
    }
    fxSlider(delay, 'delayFeedback')
    fxSlider(delay, 'delayMix')
    fxSlider(reverb, 'reverbMix')
    fxSlider(reverb, 'reverbDecay')
  }

  render(pattern: Pattern): void {
    for (const b of this.bindings) b.update(pattern)
  }
}
