import { provideActions } from '@/features/actions'
import { useNotes, type NewNoteInit } from './store'

/** Registers this feature's actions (see AppActions). */
export function install() {
  provideActions({
    // also accepts the prototype's extra options (attachTo, onCreated, kind…), see NewNoteInit
    newNote: (o) => void useNotes().newNote(o as NewNoteInit | undefined),
    openNote: (id) => useNotes().openNote(id),
    importMarkdown: () => useNotes().importMarkdown(),
    mergeNotes: () => useNotes().mergeCmd(),
  })
}
