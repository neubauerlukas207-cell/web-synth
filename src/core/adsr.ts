/** Obálka ADSR v sekundách, sustain je úroveň 0–1. */
export interface Envelope {
  attack: number
  decay: number
  sustain: number
  release: number
}

/** Nejkratší náběh/útlum – kratší skok v hlasitosti je slyšet jako lupnutí. */
export const MIN_SEGMENT = 0.003

export interface ParamEvent {
  type: 'set' | 'linear'
  time: number
  value: number
}

function normalize(env: Envelope): Envelope {
  return {
    attack: Math.max(MIN_SEGMENT, env.attack),
    decay: Math.max(MIN_SEGMENT, env.decay),
    sustain: Math.min(1, Math.max(0, env.sustain)),
    release: Math.max(MIN_SEGMENT, env.release),
  }
}

/** Úroveň obálky `t` sekund po stisku, dokud je klávesa držená (0 až `peak`). */
export function heldLevel(env: Envelope, t: number, peak = 1): number {
  const e = normalize(env)
  if (t <= 0) return 0
  if (t < e.attack) return (t / e.attack) * peak
  const sustainLevel = e.sustain * peak
  const inDecay = t - e.attack
  if (inDecay < e.decay) return peak + (sustainLevel - peak) * (inDecay / e.decay)
  return sustainLevel
}

/**
 * Úroveň obálky v čase `t` po stisku, když byla klávesa puštěna v čase `releaseAt`.
 * Release začíná z úrovně, ve které obálka zrovna byla – i uprostřed náběhu.
 */
export function envelopeLevel(env: Envelope, t: number, releaseAt: number | null, peak = 1): number {
  if (releaseAt === null || t < releaseAt) return heldLevel(env, t, peak)
  const e = normalize(env)
  const startLevel = heldLevel(env, releaseAt, peak)
  const inRelease = t - releaseAt
  if (inRelease >= e.release) return 0
  return startLevel * (1 - inRelease / e.release)
}

/** Automatizace AudioParamu pro stisk noty v čase `start`. */
export function noteOnEvents(env: Envelope, start: number, peak = 1): ParamEvent[] {
  const e = normalize(env)
  return [
    { type: 'set', time: start, value: 0 },
    { type: 'linear', time: start + e.attack, value: peak },
    { type: 'linear', time: start + e.attack + e.decay, value: e.sustain * peak },
  ]
}

/**
 * Automatizace pro puštění noty. Web Audio neumí spolehlivě „zmrazit“ právě probíhající
 * rampu (cancelAndHoldAtTime chybí ve Firefoxu), proto si úroveň v okamžiku puštění
 * spočítáme sami a release začne přesně z ní.
 */
export function noteOffEvents(
  env: Envelope,
  start: number,
  releaseTime: number,
  peak = 1,
): { events: ParamEvent[]; end: number } {
  const e = normalize(env)
  const at = Math.max(start, releaseTime)
  const level = heldLevel(env, at - start, peak)
  const end = at + e.release
  return {
    events: [
      { type: 'set', time: at, value: level },
      { type: 'linear', time: end, value: 0 },
    ],
    end,
  }
}

/**
 * Kompletní automatizace pro notu se známou délkou (sekvencer). Release začíná v čase
 * `start + duration` – pokud nota skončí ještě během attacku nebo decaye, rampa se utne
 * přesně v aktuální úrovni. Všechno se naplánuje dopředu, nic se nemusí rušit.
 */
export function noteEvents(env: Envelope, start: number, duration: number, peak = 1): { events: ParamEvent[]; end: number } {
  const e = normalize(env)
  const releaseAt = start + Math.max(0, duration)
  const attackEnd = start + e.attack
  const decayEnd = attackEnd + e.decay
  const events: ParamEvent[] = [{ type: 'set', time: start, value: 0 }]
  const levelAtRelease = heldLevel(env, releaseAt - start, peak)

  if (releaseAt <= attackEnd) {
    events.push({ type: 'linear', time: releaseAt, value: levelAtRelease })
  } else {
    events.push({ type: 'linear', time: attackEnd, value: peak })
    if (releaseAt <= decayEnd) {
      events.push({ type: 'linear', time: releaseAt, value: levelAtRelease })
    } else {
      events.push({ type: 'linear', time: decayEnd, value: e.sustain * peak })
      events.push({ type: 'set', time: releaseAt, value: levelAtRelease })
    }
  }
  const end = releaseAt + e.release
  events.push({ type: 'linear', time: end, value: 0 })
  return { events, end }
}
