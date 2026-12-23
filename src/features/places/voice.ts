/**
 * Deterministic voice and Bubbles commands for Places & trips, in English and Telugu.
 * Returns null whenever the phrase isn't clearly about places or trips, so it never steals a task
 * or fitness command. No AI. Anything that changes data is confirmed before it runs (Bubbles).
 */
export type PlacesIntent =
  | { intent: 'open_places' }
  | { intent: 'upcoming_trips' }
  | { intent: 'open_trip'; name: string }
  | { intent: 'add_place_to_trip'; trip: string | null }
  | { intent: 'today_plan' }

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2019']/g, '')
    .replace(/[.,!?।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// Telugu words: ప్రదేశాలు (places), ప్రదేశం / ప్రదేశాన్ని (place), ట్రిప్ (trip), ప్రయాణం / ప్రయాణాలు (journey),
// చూపించు (show), తెరువు / తెరవండి (open), జోడించు (add), ఈరోజు / ఈ రోజు (today), నా (my)
const TE_TRIP = '(?:ట్రిప్|ప్రయాణం|యాత్ర)'
const trimName = (s: string) =>
  s
    .replace(/^(?:the|my)\s+/, '')
    .replace(/\s+(?:trip|itinerary|plan)$/, '')
    .trim()

export function parsePlaces(raw: string): PlacesIntent | null {
  const t = norm(raw)
  if (!t) return null

  // today's travel plan
  if (/\b(?:todays?|for today)\b.*\b(?:travel|trip|itinerary|sightseeing)\b.*\b(?:plan|itinerary|schedule)?/.test(t) && /\b(?:travel|trip|itinerary|sightseeing)\b/.test(t))
    return { intent: 'today_plan' }
  if (/(?:ఈరోజు|ఈ రోజు).*(?:ప్రయాణ|ట్రిప్|యాత్ర)/.test(t)) return { intent: 'today_plan' }

  // add this place to (my) (X) trip
  let m = t.match(/^(?:please )?(?:add|put|save) (?:this|the|that) place (?:to|in|into) (?:my |the )?(.*?)\s*trip$/)
  if (m) return { intent: 'add_place_to_trip', trip: m[1].trim() || null }
  m = t.match(new RegExp(`(?:ఈ|ఆ) ప్రదేశాన్ని (?:నా )?(.*?)\\s*${TE_TRIP}(?:‌?కి|కు|లో)? (?:జోడించు|జోడించండి|చేర్చు)`))
  if (m) return { intent: 'add_place_to_trip', trip: m[1].trim() || null }

  // open (my) X trip
  m = t.match(/^(?:please )?(?:open|show|show me) (?:my |the )?(.+?) trip$/)
  if (m && !/^(?:upcoming|next|all)$/.test(m[1].trim())) return { intent: 'open_trip', name: trimName(m[1]) }
  m = t.match(new RegExp(`^(?:నా )?(.+?)\\s*${TE_TRIP}(?:ని)? (?:తెరువు|తెరవండి|చూపించు|చూపించండి)$`))
  if (m && !/^(?:నా|రాబోయే)$/.test(m[1].trim())) return { intent: 'open_trip', name: m[1].trim() }

  // upcoming trips
  if (/\b(?:upcoming|next|my|show)\b.*\btrips\b/.test(t) || /^trips$/.test(t)) return { intent: 'upcoming_trips' }
  if (/(?:నా|రాబోయే).*(?:ట్రిప్స్|ట్రిప్‌లు|ప్రయాణాలు|యాత్రలు)/.test(t)) return { intent: 'upcoming_trips' }

  // open places to visit
  if (/\b(?:open|show|go to)\b.*\bplaces(?: to visit)?\b/.test(t) || /^places to visit$/.test(t)) return { intent: 'open_places' }
  if (/(?:చూడవలసిన|చూడాల్సిన)?\s*ప్రదేశాలు.*(?:తెరువు|చూపించు|తెరవండి|చూపించండి)/.test(t)) return { intent: 'open_places' }
  return null
}

export function describePlacesIntent(i: PlacesIntent): string {
  switch (i.intent) {
    case 'open_places': return 'Opening Places to Visit'
    case 'upcoming_trips': return 'Your upcoming trips'
    case 'open_trip': return `Opening your ${i.name} trip`
    case 'add_place_to_trip': return i.trip ? `Add this place to your ${i.trip} trip` : 'Add this place to a trip'
    case 'today_plan': return 'Today’s travel plan'
  }
}
/** commands that change data: Bubbles asks before running them */
export const placesIntentChanges = (i: PlacesIntent) => i.intent === 'add_place_to_trip'
