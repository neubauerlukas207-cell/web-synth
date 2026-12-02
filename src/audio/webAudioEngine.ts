import { noteEvents, noteOffEvents, noteOnEvents, type Envelope, type ParamEvent } from '../core/adsr'
import type { AudioEngine } from '../core/engine'
import { generateImpulse } from '../core/impulse'
import { midiToFreq } from '../core/music'
import type { DrumId } from '../core/pattern'
import {
  fxValue,
  lfoTargetOf,
  synthEnvelope,
  synthValue,
  waveformOf,
  type FxParams,
  type SynthParams,
} from '../core/params'
import { delaySeconds } from '../core/timing'

/** Kolik hlasů může znít naráz; další nota ukradne nejstarší hlas. */
const MAX_VOICES = 16
/** Rezerva hlasitosti na hlas, aby akord nepřebudil výstup. */
const VOICE_GAIN = 0.28
/** Rozsah obálky filtru a LFO v centech (4 oktávy / 2 oktávy). */
const FILTER_ENV_CENTS = 4800
const LFO_CUTOFF_CENTS = 2400
const LFO_PITCH_CENTS = 50

function applyEvents(param: AudioParam, events: ParamEvent[]): void {
  for (const e of events) {
    if (e.type === 'set') param.setValueAtTime(e.value, e.time)
    else param.linearRampToValueAtTime(e.value, e.time)
  }
}

/** Zruší budoucí automatizaci a podrží aktuální hodnotu (Firefox nemá cancelAndHoldAtTime). */
function holdAt(param: AudioParam, time: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(time)
  } else {
    const value = param.value
    param.cancelScheduledValues(time)
    param.setValueAtTime(value, time)
  }
}

/** Jeden hlas syntezátoru: 2 rozladěné oscilátory → rezonanční filtr → VCA. */
class Voice {
  readonly oscillators: OscillatorNode[]
  readonly filter: BiquadFilterNode
  readonly amp: GainNode
  released = false
  endTime = Infinity

  constructor(
    private readonly ctx: AudioContext,
    readonly midi: number,
    readonly start: number,
    /** Známý konec noty (sekvencer), nebo null pro drženou klávesu. */
    releaseAt: number | null,
    private readonly env: Envelope,
    private readonly peak: number,
    private readonly filterPeak: number,
    params: SynthParams,
    destination: AudioNode,
    lfoCutoff: AudioNode,
    lfoPitch: AudioNode,
    onEnded: (v: Voice) => void,
  ) {
    const freq = midiToFreq(midi)
    const detune = synthValue(params, 'detune')
    this.filter = ctx.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = synthValue(params, 'cutoff')
    this.filter.Q.value = synthValue(params, 'resonance')
    this.amp = ctx.createGain()
    this.amp.gain.value = 0
    this.filter.connect(this.amp).connect(destination)
    lfoCutoff.connect(this.filter.detune)

    this.oscillators = [-detune / 2, detune / 2].map((cents) => {
      const osc = ctx.createOscillator()
      osc.type = waveformOf(params)
      osc.frequency.value = freq
      osc.detune.value = cents
      lfoPitch.connect(osc.detune)
      osc.connect(this.filter)
      osc.start(start)
      return osc
    })
    this.oscillators[0]!.onended = () => {
      this.disconnect(lfoCutoff, lfoPitch)
      onEnded(this)
    }

    if (releaseAt === null) {
      applyEvents(this.amp.gain, noteOnEvents(env, start, peak))
      applyEvents(this.filter.detune, noteOnEvents(env, start, filterPeak))
    } else {
      const amp = noteEvents(env, start, releaseAt - start, peak)
      applyEvents(this.amp.gain, amp.events)
      applyEvents(this.filter.detune, noteEvents(env, start, releaseAt - start, filterPeak).events)
      this.stopAt(amp.end)
    }
  }

  /** Puštění držené klávesy – vždy „teď“, takže stačí zrušit plán a navázat spočtenou úrovní. */
  release(now: number): void {
    if (this.released) return
    const at = Math.max(now, this.start)
    for (const [param, peak] of [
      [this.amp.gain, this.peak],
      [this.filter.detune, this.filterPeak],
    ] as const) {
      param.cancelScheduledValues(at)
      applyEvents(param, noteOffEvents(this.env, this.start, at, peak).events)
    }
    this.stopAt(noteOffEvents(this.env, this.start, at, this.peak).end)
  }

  private stopAt(end: number): void {
    this.released = true
    this.endTime = end
    for (const osc of this.oscillators) osc.stop(end + 0.02)
  }

  /** Rychlé umlčení (stop, kradení hlasu) – krátký útlum místo lupnutí. */
  kill(): void {
    const now = this.ctx.currentTime
    this.released = true
    holdAt(this.amp.gain, now)
    this.amp.gain.setTargetAtTime(0, now, 0.01)
    // stop() lze volat opakovaně, platí poslední naplánovaný čas
    for (const osc of this.oscillators) osc.stop(Math.min(this.endTime, now + 0.06) + 0.02)
  }

  private disconnect(lfoCutoff: AudioNode, lfoPitch: AudioNode): void {
    lfoCutoff.disconnect(this.filter.detune)
    for (const osc of this.oscillators) {
      lfoPitch.disconnect(osc.detune)
      osc.disconnect()
    }
    this.filter.disconnect()
    this.amp.disconnect()
  }
}

/** Skutečné zvukové jádro nad Web Audio API. */
export class WebAudioEngine implements AudioEngine {
  readonly ctx: AudioContext
  readonly analyser: AnalyserNode
  private readonly master: GainNode
  private readonly synthBus: GainNode
  private readonly drumBus: GainNode
  private readonly delay: DelayNode
  private readonly delayFeedback: GainNode
  private readonly delaySend: GainNode
  private readonly convolver: ConvolverNode
  private readonly reverbSend: GainNode
  private readonly drumReverbSend: GainNode
  private readonly lfo: OscillatorNode
  private readonly lfoCutoff: GainNode
  private readonly lfoPitch: GainNode
  private readonly noise: AudioBuffer

  private synth: SynthParams
  private reverbSeconds = 0
  private readonly voices = new Set<Voice>()
  private readonly held = new Map<number, Voice>()
  private openHat: GainNode | null = null

  constructor(synth: SynthParams, fx: FxParams, bpm: number) {
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    const ctx = this.ctx
    this.synth = synth

    // master → kompresor (ochrana proti přebuzení) → analyzátor → výstup
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.75
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -10
    compressor.ratio.value = 4
    this.master = ctx.createGain()
    this.master.gain.value = 0.9
    this.master.connect(compressor).connect(this.analyser).connect(ctx.destination)

    this.synthBus = ctx.createGain()
    this.drumBus = ctx.createGain()
    this.drumBus.gain.value = 0.8
    this.synthBus.connect(this.master)
    this.drumBus.connect(this.master)

    // delay se zpětnou vazbou (jen syntezátor)
    this.delay = ctx.createDelay(2)
    this.delayFeedback = ctx.createGain()
    this.delaySend = ctx.createGain()
    this.synthBus.connect(this.delaySend).connect(this.delay)
    this.delay.connect(this.delayFeedback).connect(this.delay)
    this.delay.connect(this.master)

    // reverb přes konvoluci s vygenerovanou impulsní odezvou
    this.convolver = ctx.createConvolver()
    this.reverbSend = ctx.createGain()
    this.drumReverbSend = ctx.createGain()
    this.synthBus.connect(this.reverbSend).connect(this.convolver)
    this.drumBus.connect(this.drumReverbSend).connect(this.convolver)
    this.delay.connect(this.reverbSend)
    this.convolver.connect(this.master)

    // jedno LFO pro všechny hlasy, přes dva zesilovače na filtr nebo výšku
    this.lfo = ctx.createOscillator()
    this.lfo.type = 'sine'
    this.lfoCutoff = ctx.createGain()
    this.lfoPitch = ctx.createGain()
    this.lfo.connect(this.lfoCutoff)
    this.lfo.connect(this.lfoPitch)
    this.lfo.start()

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    this.setSynthParams(synth)
    this.setFxParams(fx, bpm)
  }

  now(): number {
    return this.ctx.currentTime
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume()
  }

  setSynthParams(params: SynthParams): void {
    this.synth = params
    const t = this.ctx.currentTime
    const smooth = (param: AudioParam, value: number) => {
      param.setTargetAtTime(value, t, 0.02)
    }
    smooth(this.synthBus.gain, synthValue(params, 'volume'))
    smooth(this.lfo.frequency, synthValue(params, 'lfoRate'))
    const depth = synthValue(params, 'lfoDepth')
    const target = lfoTargetOf(params)
    smooth(this.lfoCutoff.gain, target === 'cutoff' ? depth * LFO_CUTOFF_CENTS : 0)
    smooth(this.lfoPitch.gain, target === 'pitch' ? depth * LFO_PITCH_CENTS : 0)
    // znějící hlasy reagují na filtr hned, ostatní parametry platí od další noty
    for (const v of this.voices) {
      smooth(v.filter.frequency, synthValue(params, 'cutoff'))
      smooth(v.filter.Q, synthValue(params, 'resonance'))
    }
  }

  setFxParams(params: FxParams, bpm: number): void {
    const t = this.ctx.currentTime
    this.delay.delayTime.setTargetAtTime(delaySeconds(params.delayDivision, bpm), t, 0.05)
    this.delayFeedback.gain.setTargetAtTime(fxValue(params, 'delayFeedback'), t, 0.02)
    this.delaySend.gain.setTargetAtTime(fxValue(params, 'delayMix'), t, 0.02)
    const reverb = fxValue(params, 'reverbMix')
    this.reverbSend.gain.setTargetAtTime(reverb, t, 0.02)
    this.drumReverbSend.gain.setTargetAtTime(reverb * 0.4, t, 0.02)

    const seconds = fxValue(params, 'reverbDecay')
    if (Math.abs(seconds - this.reverbSeconds) > 0.05) {
      this.reverbSeconds = seconds
      const [left, right] = generateImpulse(this.ctx.sampleRate, seconds)
      const ir = this.ctx.createBuffer(2, left.length, this.ctx.sampleRate)
      ir.copyToChannel(left, 0)
      ir.copyToChannel(right, 1)
      this.convolver.buffer = ir
    }
  }

  playNote(midi: number, time: number, duration: number, velocity: number): void {
    this.startVoice(midi, time, time + duration, velocity)
  }

  noteOn(midi: number, velocity: number): void {
    this.held.get(midi)?.release(this.ctx.currentTime)
    this.held.set(midi, this.startVoice(midi, this.ctx.currentTime, null, velocity))
  }

  noteOff(midi: number): void {
    this.held.get(midi)?.release(this.ctx.currentTime)
    this.held.delete(midi)
  }

  allNotesOff(): void {
    for (const v of this.voices) v.kill()
    this.held.clear()
    if (this.openHat) this.chokeOpenHat(this.ctx.currentTime)
  }

  private startVoice(midi: number, time: number, releaseAt: number | null, velocity: number): Voice {
    if (this.voices.size >= MAX_VOICES) {
      const oldest = [...this.voices].sort((a, b) => a.start - b.start)[0]
      if (oldest) {
        oldest.kill()
        this.voices.delete(oldest)
      }
    }
    const voice = new Voice(
      this.ctx,
      midi,
      time,
      releaseAt,
      synthEnvelope(this.synth),
      velocity * VOICE_GAIN,
      synthValue(this.synth, 'filterEnv') * FILTER_ENV_CENTS,
      this.synth,
      this.synthBus,
      this.lfoCutoff,
      this.lfoPitch,
      (v) => this.voices.delete(v),
    )
    this.voices.add(voice)
    return voice
  }

  // --- bicí: všechno syntetizované, žádné samply ---------------------------------

  triggerDrum(id: DrumId, time: number, velocity: number): void {
    switch (id) {
      case 'kick':
        this.tone(time, velocity, 'sine', 160, 42, 0.12, 0.45)
        break
      case 'tom':
        this.tone(time, velocity * 0.8, 'sine', 230, 110, 0.25, 0.4)
        break
      case 'snare':
        this.noiseHit(time, velocity * 0.7, 'highpass', 1200, 0.7, 0.2)
        this.tone(time, velocity * 0.45, 'triangle', 190, 160, 0.05, 0.12)
        break
      case 'clap':
        this.clap(time, velocity)
        break
      case 'closedHat':
        this.chokeOpenHat(time)
        this.noiseHit(time, velocity * 0.35, 'highpass', 7500, 0.7, 0.05)
        break
      case 'openHat':
        this.chokeOpenHat(time)
        this.openHat = this.noiseHit(time, velocity * 0.3, 'highpass', 7000, 0.7, 0.4)
        break
    }
  }

  /** Tón s klesající výškou (kopák, tom, tělo virblu). */
  private tone(
    time: number,
    velocity: number,
    type: OscillatorType,
    fromHz: number,
    toHz: number,
    sweep: number,
    decay: number,
  ): void {
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(fromHz, time)
    osc.frequency.exponentialRampToValueAtTime(toHz, time + sweep)
    gain.gain.setValueAtTime(velocity, time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay)
    osc.connect(gain).connect(this.drumBus)
    osc.start(time)
    osc.stop(time + decay + 0.05)
    osc.onended = () => {
      gain.disconnect()
    }
  }

  /** Filtrovaný šum s rychlým útlumem (hi-hat, virbl). */
  private noiseHit(
    time: number,
    velocity: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    decay: number,
  ): GainNode {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = freq
    filter.Q.value = q
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(velocity, time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay)
    src.connect(filter).connect(gain).connect(this.drumBus)
    src.start(time, Math.random() * 0.5)
    src.stop(time + decay + 0.05)
    src.onended = () => {
      gain.disconnect()
    }
    return gain
  }

  /** Tlesknutí = tři rychlé záblesky šumu a pak dozvuk. */
  private clap(time: number, velocity: number): void {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 1300
    filter.Q.value = 1.1
    const gain = this.ctx.createGain()
    const g = gain.gain
    g.setValueAtTime(0, time)
    for (let i = 0; i < 3; i++) {
      const t = time + i * 0.011
      g.setValueAtTime(velocity * 0.9, t)
      g.exponentialRampToValueAtTime(velocity * 0.15, t + 0.009)
    }
    g.setValueAtTime(velocity * 0.7, time + 0.033)
    g.exponentialRampToValueAtTime(0.001, time + 0.25)
    src.connect(filter).connect(gain).connect(this.drumBus)
    src.start(time)
    src.stop(time + 0.3)
    src.onended = () => {
      gain.disconnect()
    }
  }

  /** Zavřený hat utne otevřený – jako na skutečné hi-hatce. */
  private chokeOpenHat(time: number): void {
    if (!this.openHat) return
    holdAt(this.openHat.gain, time)
    this.openHat.gain.setTargetAtTime(0, time, 0.008)
    this.openHat = null
  }
}
