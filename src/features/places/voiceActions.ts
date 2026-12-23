/**
 * Runs a Places voice / Bubbles intent (voice.ts). Opening things runs at once; adding a place to a
 * trip is confirmed in Bubbles first. "This place" is the place whose dialog is open. Returns the
 * line Bubbles says back. No AI.
 */
import { useUi } from '@/stores/ui'
import { useActions } from '@/features/actions'
import { useTimeline } from '@/features/timeline/store'
import { fmtTime } from '@/lib/date'
import { normName } from './engine'
import type { PlacesIntent } from './voice'
import { usePlaces } from './store'

export async function runPlacesIntent(i: PlacesIntent): Promise<string> {
  const ui = useUi()
  const act = useActions()
  const pl = usePlaces()
  if (i.intent === 'open_places') {
    act.openPlaces()
    return 'Places to Visit is open.'
  }
  await pl.load()
  if (i.intent === 'upcoming_trips') {
    act.openPlaces()
    useTimeline().mode = 'places'
    const n = pl.upcoming.length
    return n ? `You have ${n} upcoming trip${n === 1 ? '' : 's'}: ${pl.upcoming.slice(0, 3).map((t) => t.name).join(', ')}.` : 'No upcoming trips.'
  }
  if (i.intent === 'open_trip') {
    act.openTrip(i.name)
    return `Opening ${i.name}.`
  }
  if (i.intent === 'today_plan') {
    const today = pl.today()
    const live = pl.trips.filter((t) => t.start_date && t.start_date <= today && (t.end_date ?? t.start_date) >= today && t.status !== 'archived')
    if (!live.length) return 'No trip today.'
    const d = await pl.loadTrip(live[0].id)
    act.openTrip(live[0].id)
    const stops = (d?.stops ?? []).filter((s) => s.day === today).sort((a, b) => a.position - b.position)
    if (!stops.length) return `${live[0].name} has nothing planned today.`
    return `Today on ${live[0].name}: ${stops.map((s) => (pl.place(s.place_id)?.name ?? 'a place') + (s.time ? ' at ' + fmtTime(s.time) : '')).join(', ')}.`
  }
  // add_place_to_trip: needs an open place
  const p = pl.place(pl.focusPlace)
  if (!p) return 'Open a place first, then say “add this place to my trip”.'
  const want = i.trip ? normName(i.trip) : ''
  const live = pl.trips.filter((t) => t.status === 'planned' || t.status === 'active')
  const t = want ? live.find((x) => normName(x.name) === want) ?? live.find((x) => normName(x.name).includes(want)) : live.length === 1 ? live[0] : null
  if (!t) {
    ui.open('placeToTrip', { placeIds: [p.id] })
    return want ? `I couldn’t find a trip called ${i.trip}; choose one.` : 'Which trip? Choose one.'
  }
  const added = await pl.addStops(t.id, [{ place_id: p.id, day: null }])
  return added.length ? `Added ${p.name} to ${t.name}, under Unscheduled.` : `Couldn’t add ${p.name}.`
}
