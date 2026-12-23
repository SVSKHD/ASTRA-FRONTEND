/** Display labels and icons for Places & trips (Material Symbols names). */
import type { AiAction, PlaceCategory, StopStatus } from './types'

export const CATEGORY_LABEL: Record<PlaceCategory, string> = {
  attraction: 'Attraction', temple: 'Temple', religious: 'Place of worship', historic: 'Historic site', museum: 'Museum',
  restaurant: 'Restaurant', cafe: 'Café', park: 'Park', nature: 'Nature', beach: 'Beach', viewpoint: 'Viewpoint',
  resort: 'Resort', hotel: 'Hotel', shopping: 'Shopping', nightlife: 'Nightlife', other: 'Place',
}
export const CATEGORY_ICON: Record<string, string> = {
  attraction: 'attractions', temple: 'temple_hindu', religious: 'church', historic: 'account_balance', museum: 'museum',
  restaurant: 'restaurant', cafe: 'local_cafe', park: 'park', nature: 'forest', beach: 'beach_access', viewpoint: 'landscape',
  resort: 'pool', hotel: 'hotel', shopping: 'shopping_bag', nightlife: 'nightlife', other: 'place',
}
export const STOP_STATUS: Record<StopStatus, { l: string; i: string }> = {
  planned: { l: 'Planned', i: 'schedule' },
  visited: { l: 'Visited', i: 'where_to_vote' },
  skipped: { l: 'Skipped', i: 'block' },
}
export const COLLECTION_ICONS = ['bookmarks', 'temple_hindu', 'restaurant', 'pool', 'directions_car', 'flight', 'weekend', 'hiking', 'beach_access', 'local_cafe', 'museum', 'favorite']

export const AI_ACTION: Record<AiAction, { l: string; i: string; hint: string }> = {
  missed_places: { l: 'Places I’ve missed', i: 'travel_explore', hint: 'Well-known places near your trip that aren’t in it' },
  nearby: { l: 'Nearby attractions', i: 'near_me', hint: 'Attractions close to your stops' },
  hidden_gems: { l: 'Hidden gems', i: 'diamond', hint: 'Less-visited places worth a stop' },
  temples: { l: 'Temples', i: 'temple_hindu', hint: 'Temples near your itinerary' },
  food: { l: 'Restaurants & cafés', i: 'restaurant', hint: 'Places to eat near your stops' },
  family: { l: 'Family-friendly', i: 'family_restroom', hint: 'Good with children' },
  review_itinerary: { l: 'Review my itinerary', i: 'rate_review', hint: 'A short review of the plan' },
  optimize_order: { l: 'Optimise travel order', i: 'route', hint: 'Shortest order per day (no AI)' },
  closed_alternatives: { l: 'Alternatives for closed places', i: 'event_busy', hint: 'Open places like the closed ones' },
  conflicts: { l: 'Scheduling conflicts', i: 'warning', hint: 'Overlaps, closures, tight days (no AI)' },
  fill_days: { l: 'Fill light days', i: 'calendar_add_on', hint: 'Ideas for days with free time' },
  custom: { l: 'Ask anything', i: 'edit_note', hint: 'Your own question about this trip' },
}
