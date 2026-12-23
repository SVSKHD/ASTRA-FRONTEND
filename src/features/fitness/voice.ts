/**
 * Fitness voice commands, parsed deterministically (no AI): "start my workout", "log 12 reps",
 * "record 20 kg", "12 reps at 20 kilos", "start a 60-second rest timer", "show my previous
 * workout", "complete my workout". Numbers can be digits or words in English, Telugu or Hindi
 * (as Bubbles hears mixed speech). Anything it can't read returns null; only then, and only when
 * the person turned that workflow on, may Aureon's voice_interpret workflow be asked.
 */
export type FitnessIntent =
  | { intent: 'start_workout' }
  | { intent: 'show_today' }
  | { intent: 'log_reps'; reps: number }
  | { intent: 'log_weight'; kg: number; unit: 'kg' | 'lb' }
  | { intent: 'log_set'; reps: number; kg: number; unit: 'kg' | 'lb' }
  | { intent: 'rest_timer'; seconds: number }
  | { intent: 'show_previous' }
  | { intent: 'complete_workout' }
  | { intent: 'pause_workout' }
  | { intent: 'resume_workout' }
  | { intent: 'next_exercise' }

const WORDS: Record<string, number> = {
  // English
  zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  // Telugu (as transliterated speech)
  okati: 1, rendu: 2, moodu: 3, mudu: 3, naalugu: 4, nalugu: 4, aidu: 5, aaru: 6, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
  padakondu: 11, pannendu: 12, padamudu: 13, padhnalugu: 14, padihenu: 15, padaharu: 16, padihedu: 17, paddenimidi: 18,
  pandommidi: 19, iravai: 20, muppai: 30, nalabhai: 40, yabhai: 50, aravai: 60, debbai: 70, enabhai: 80, tombhai: 90, vanda: 100,
  // Hindi
  ek: 1, do: 2, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11,
  barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20,
  tees: 30, chalis: 40, chalees: 40, pachaas: 50, pachas: 50, saath: 60, sau: 100,
}
const UNITS_TENS = new Set([20, 30, 40, 50, 60, 70, 80, 90])

/** normalise: lower case, words for numbers ("twenty five" → 25, "one hundred" → 100, "2.5") */
export function normalise(text: string): string {
  const toks = text
    .toLowerCase()
    .replace(/(\d)\s*(kgs?|kilos?|kilograms?|lbs?|pounds?|s|sec|secs|seconds?|mins?|minutes?)\b/g, '$1 $2')
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    if (t in WORDS && !(['a', 'an', 'do'].includes(t) && !/^(minute|second|min|sec|hundred)/.test(toks[i + 1] ?? ''))) {
      let v = WORDS[t]
      if (UNITS_TENS.has(v) && toks[i + 1] in WORDS && WORDS[toks[i + 1]] < 10 && WORDS[toks[i + 1]] > 0) v += WORDS[toks[++i]]
      if (toks[i + 1] === 'hundred') {
        v = (v || 1) * 100
        i++
      }
      if (toks[i + 1] === 'and' && toks[i + 2] === 'a' && toks[i + 3] === 'half') {
        v += 0.5
        i += 3
      }
      out.push(String(v))
    } else if (t === 'half' && /^(minute|min)/.test(toks[i + 1] ?? '')) out.push('0.5')
    else out.push(t)
  }
  return out.join(' ')
}

const NUM = '(\\d+(?:\\.\\d+)?)'
const KG = '(kgs?|kilos?|kilograms?|kilo|kg)'
const LB = '(lbs?|pounds?)'
const REPS = '(reps?|repetitions?|times)'
const unitOf = (u: string): 'kg' | 'lb' => (/^(lb|pound)/.test(u) ? 'lb' : 'kg')

export function parseFitness(text: string): FitnessIntent | null {
  const t = normalise(text)
  if (!t) return null
  let m: RegExpMatchArray | null

  // rest timer: "start a 60 second rest timer", "rest 90", "rest for 2 minutes", "1.5 minute rest"
  if (/\brest\b|\btimer\b|\bbreak\b/.test(t)) {
    m = t.match(new RegExp(`${NUM}\\s*(seconds?|secs?|s|minutes?|mins?|m)?\\b`))
    if (m) {
      const n = Number(m[1])
      const min = /^m/.test(m[2] ?? '') || (!m[2] && n <= 5)
      const seconds = Math.round(min ? n * 60 : n)
      if (seconds > 0 && seconds <= 3600) return { intent: 'rest_timer', seconds }
    }
  }
  // a whole set: "12 reps at 20 kg", "20 kilos for 12 reps", "log 8 reps with 50 pounds"
  m = t.match(new RegExp(`${NUM}\\s*${REPS}\\s*(?:at|with|of|for|x|on)?\\s*${NUM}\\s*(${KG.slice(1, -1)}|${LB.slice(1, -1)})\\b`))
  if (m) return { intent: 'log_set', reps: Math.round(Number(m[1])), kg: Number(m[3]), unit: unitOf(m[4]) }
  m = t.match(new RegExp(`${NUM}\\s*(${KG.slice(1, -1)}|${LB.slice(1, -1)})\\s*(?:for|x|times|by)?\\s*${NUM}\\s*${REPS}`))
  if (m) return { intent: 'log_set', reps: Math.round(Number(m[3])), kg: Number(m[1]), unit: unitOf(m[2]) }
  // reps only: "log 12 reps", "did 12 repetitions", "12 reps"
  m = t.match(new RegExp(`${NUM}\\s*${REPS}\\b`))
  if (m && Number.isInteger(Number(m[1]))) return { intent: 'log_reps', reps: Number(m[1]) }
  // weight only: "record 20 kg", "weight 45 pounds"
  m = t.match(new RegExp(`${NUM}\\s*(${KG.slice(1, -1)}|${LB.slice(1, -1)})\\b`))
  if (m) return { intent: 'log_weight', kg: Number(m[1]), unit: unitOf(m[2]) }

  if (/\b(previous|last)\b.*\b(workout|session|time)\b|\bshow (my )?previous\b|\blast time\b/.test(t)) return { intent: 'show_previous' }
  if (/\b(today|todays)\b.*\b(exercises?|workout|plan|session)\b|\bwhat.*\btoday\b/.test(t)) return { intent: 'show_today' }
  if (/\b(complete|finish|end|done with|stop)\b.*\b(workout|session|training)\b|\bworkout (complete|done|finished)\b/.test(t)) return { intent: 'complete_workout' }
  if (/\b(pause)\b.*\b(workout|session)?\b/.test(t)) return { intent: 'pause_workout' }
  if (/\b(resume|continue|unpause)\b/.test(t)) return { intent: 'resume_workout' }
  if (/\bnext (exercise|one|move)\b/.test(t)) return { intent: 'next_exercise' }
  if (/\b(start|begin|open)\b.*\b(workout|session|training)\b|\blet.?s (train|workout)\b/.test(t)) return { intent: 'start_workout' }
  return null
}

/** what Bubbles says back, plainly */
export function describeIntent(i: FitnessIntent): string {
  switch (i.intent) {
    case 'start_workout':
      return 'Start your workout'
    case 'show_today':
      return 'Show today’s exercises'
    case 'log_reps':
      return `Log ${i.reps} reps`
    case 'log_weight':
      return `Record ${i.kg} ${i.unit}`
    case 'log_set':
      return `Log ${i.reps} reps at ${i.kg} ${i.unit}`
    case 'rest_timer':
      return `Start a ${i.seconds >= 60 && i.seconds % 60 === 0 ? i.seconds / 60 + '-minute' : i.seconds + '-second'} rest timer`
    case 'show_previous':
      return 'Show your previous workout'
    case 'complete_workout':
      return 'Complete your workout'
    case 'pause_workout':
      return 'Pause your workout'
    case 'resume_workout':
      return 'Resume your workout'
    case 'next_exercise':
      return 'Go to the next exercise'
  }
}
