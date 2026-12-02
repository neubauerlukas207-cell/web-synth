import './style.css'
import { WebAudioEngine } from './audio/webAudioEngine'
import { keyToMidi, noteName, OCTAVE_DOWN_KEY, OCTAVE_UP_KEY } from './core/music'
import {
  DRUM_TRACKS,
  emptyDrums,
  emptyRoll,
  MAX_ROLL_OCTAVE,
  MIN_ROLL_OCTAVE,
  patternFromHash,
  patternToHash,
  type Pattern,
} from './core/pattern'
import { buildPreset, DEFAULT_PRESET, PATTERN_PRESET_NAMES } from './core/presets'
import type { Timer } from './core/scheduler'
import { clamp, MAX_BPM, MIN_BPM } from './core/timing'
import { Transport } from './core/transport'
import { ControlsView } from './ui/controls'
import { byId, h } from './ui/dom'
import { KeyboardView } from './ui/keyboardView'
import { RollView } from './ui/rollView'
import { SequencerView } from './ui/sequencerView'
import { Store } from './ui/store'
import { Visualizer } from './ui/visualizer'

const store = new Store(patternFromHash(location.hash) ?? buildPreset(DEFAULT_PRESET))

// --- audio se vytváří až po prvním gestu uživatele (autoplay policy prohlížečů) ---------

let engine: WebAudioEngine | null = null
let transport: Transport | null = null

const intervalTimer = (): Timer => {
  let id: number | undefined
  return {
    start(callback, ms) {
      id = window.setInterval(callback, ms)
    },
    stop() {
      window.clearInterval(id)
    },
  }
}

async function ensureAudio(): Promise<WebAudioEngine> {
  if (!engine) {
    const p = store.pattern
    engine = new WebAudioEngine(p.synth, p.fx, p.bpm)
    transport = new Transport(engine, () => store.pattern, intervalTimer())
    visualizer.attach(engine.analyser)
  }
  await engine.resume()
  return engine
}

// --- pohledy --------------------------------------------------------------------------

const playButton = byId('play', HTMLButtonElement)
const bpmInput = byId('bpm', HTMLInputElement)
const swingInput = byId('swing', HTMLInputElement)
const swingValue = byId('swing-value', HTMLOutputElement)
const presetSelect = byId('preset', HTMLSelectElement)
const octaveSelect = byId('octave', HTMLSelectElement)
const octaveLabel = byId('octave-label', HTMLOutputElement)
const toast = byId('toast')

const sequencer = new SequencerView(byId('drum-grid'), store, (track) => {
  void ensureAudio().then((e) => {
    e.triggerDrum(DRUM_TRACKS[track]!.id, e.now(), 0.9)
  })
})
const roll = new RollView(byId('roll-grid'), store, (midi) => {
  void ensureAudio().then((e) => {
    e.playNote(midi, e.now(), 0.2, 0.8)
  })
})
const controls = new ControlsView(byId('synth-panel'), byId('fx-panel'), store)
const visualizer = new Visualizer(byId('spectrum', HTMLCanvasElement), byId('wave', HTMLCanvasElement))

let keyboardOctave = 4
const keyboard = new KeyboardView(byId('keyboard'), playLive, stopLive)

presetSelect.append(
  h('option', { value: '' }, 'Předvolba…'),
  ...PATTERN_PRESET_NAMES.map((name) => h('option', { value: name }, name)),
)
for (let o = MIN_ROLL_OCTAVE; o <= MAX_ROLL_OCTAVE; o++) {
  octaveSelect.append(h('option', { value: o }, `C${o}–H${o + 1}`))
}

function render(p: Pattern): void {
  sequencer.render(p)
  roll.render(p)
  controls.render(p)
  if (document.activeElement !== bpmInput) bpmInput.value = String(p.bpm)
  swingInput.value = String(p.swing)
  swingValue.textContent = `${p.swing} %`
  octaveSelect.value = String(p.rollOctave)
}

store.subscribe((p) => {
  // replaceState: sdílitelný odkaz bez zaplavení historie prohlížeče
  history.replaceState(null, '', patternToHash(p))
  engine?.setSynthParams(p.synth)
  engine?.setFxParams(p.fx, p.bpm)
  render(p)
})

// --- transport ------------------------------------------------------------------------

function setPlaying(playing: boolean): void {
  playButton.classList.toggle('playing', playing)
  playButton.setAttribute('aria-pressed', String(playing))
  playButton.setAttribute('aria-label', playing ? 'Zastavit' : 'Přehrát')
  playButton.querySelector('.play-text')!.textContent = playing ? 'Stop' : 'Přehrát'
  if (!playing) {
    sequencer.setPlayhead(-1)
    roll.setPlayhead(-1)
  }
}

async function togglePlay(): Promise<void> {
  await ensureAudio()
  if (!transport) return
  if (transport.isPlaying) transport.stop()
  else transport.play()
  setPlaying(transport.isPlaying)
}

playButton.addEventListener('click', () => {
  void togglePlay()
})

bpmInput.addEventListener('change', () => {
  const bpm = Math.round(Number(bpmInput.value))
  store.update((p) => (p.bpm = Number.isFinite(bpm) ? clamp(bpm, MIN_BPM, MAX_BPM) : p.bpm))
  bpmInput.value = String(store.pattern.bpm)
})
swingInput.addEventListener('input', () => {
  store.update((p) => (p.swing = Number(swingInput.value)))
})
octaveSelect.addEventListener('change', () => {
  store.update((p) => (p.rollOctave = Number(octaveSelect.value)))
})
presetSelect.addEventListener('change', () => {
  if (presetSelect.value) store.set(buildPreset(presetSelect.value))
  presetSelect.value = ''
})
byId('clear').addEventListener('click', () => {
  store.update((p) => {
    p.drums = emptyDrums()
    p.roll = emptyRoll()
  })
})

let toastTimer: number | undefined
function showToast(text: string): void {
  toast.textContent = text
  toast.classList.add('visible')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.classList.remove('visible')
  }, 2200)
}

byId('share').addEventListener('click', () => {
  navigator.clipboard.writeText(location.href).then(
    () => {
      showToast('Odkaz na pattern je ve schránce')
    },
    () => {
      showToast('Zkopíruj adresu z adresního řádku')
    },
  )
})

// vložený odkaz s jiným patternem do stejné stránky
window.addEventListener('hashchange', () => {
  const p = patternFromHash(location.hash)
  if (p) store.set(p)
})

// --- živé hraní -----------------------------------------------------------------------

function playLive(midi: number): void {
  keyboard.setActive(midi, true)
  void ensureAudio().then((e) => {
    e.noteOn(midi, 0.85)
  })
}

function stopLive(midi: number): void {
  keyboard.setActive(midi, false)
  engine?.noteOff(midi)
}

function renderKeyboard(): void {
  keyboard.render((keyboardOctave + 1) * 12)
  octaveLabel.textContent = `od ${noteName((keyboardOctave + 1) * 12)}`
}

const pressed = new Map<string, number>()

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
}

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
  if (e.code === 'Space') {
    e.preventDefault()
    void togglePlay()
    return
  }
  if (e.code === OCTAVE_DOWN_KEY || e.code === OCTAVE_UP_KEY) {
    keyboardOctave = clamp(keyboardOctave + (e.code === OCTAVE_UP_KEY ? 1 : -1), 1, 6)
    renderKeyboard()
    return
  }
  const midi = keyToMidi(e.code, (keyboardOctave + 1) * 12)
  if (midi === null || pressed.has(e.code)) return
  pressed.set(e.code, midi)
  playLive(midi)
})

window.addEventListener('keyup', (e) => {
  const midi = pressed.get(e.code)
  if (midi === undefined) return
  pressed.delete(e.code)
  stopLive(midi)
})

// při ztrátě fokusu by klávesa zůstala viset
window.addEventListener('blur', () => {
  for (const midi of pressed.values()) stopLive(midi)
  pressed.clear()
})

// --- animace: ukazatel kroku a vizualizace --------------------------------------------

function frame(): void {
  if (engine && transport?.isPlaying) {
    const step = transport.playhead.current(engine.now())
    if (step !== null) {
      sequencer.setPlayhead(step)
      roll.setPlayhead(step)
    }
  }
  visualizer.draw()
  requestAnimationFrame(frame)
}

renderKeyboard()
render(store.pattern)
history.replaceState(null, '', patternToHash(store.pattern))
requestAnimationFrame(frame)
