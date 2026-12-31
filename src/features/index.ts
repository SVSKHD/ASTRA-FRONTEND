/** Installs every feature's actions. Called once from main.ts after Pinia. */
import { install as todo } from './todo'
import { install as calendar } from './calendar'
import { install as notes } from './notes'
import { install as reminders } from './reminders'
import { install as integrations } from './integrations'
import { install as shell } from './shell'
import { install as bubbles } from './bubbles'
import { install as v4 } from './v4'
import { install as timeline } from './timeline'
import { install as chat } from './chat'
import { install as places } from './places'
import { install as journal } from './journal'

export function installFeatures() {
  todo()
  calendar()
  notes()
  reminders()
  integrations()
  shell()
  bubbles()
  v4()
  timeline()
  chat()
  places()
  journal()
}
