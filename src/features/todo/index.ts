import { provideActions } from '@/features/actions'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { markRolloverSeen, pendingTasks, rolloverSeen } from './rollover'
import { openNew, openTask, quickAdd, toggleTask } from './tasks'

function openRollover() {
  useUi().open('roll', {})
}

/** Registers this feature's actions (see AppActions). */
export function install() {
  const ui = useUi()
  provideActions({
    newTask: (init) => openNew(init || {}),
    quickAdd,
    openTask,
    toggleTask,
    openRollover,
    openAgenda: (date) => ui.open('agenda', { date }),
    // The calendar feature registers its own openDatePicker for 'calendar'.
    openDatePicker: (kind) => ui.open('dp', { kind: kind || 'calendar' }),
  })

  // Closing the carry-over prompt (Later / Esc / apply) dismisses this set of tasks.
  ui.onClose('roll', () => markRolloverSeen(useWorkspace().tasks))

  // On launch, offer the carry-over prompt once for a new set of unfinished tasks.
  const tasks = useWorkspace().tasks
  if (pendingTasks(tasks).length && !rolloverSeen(tasks)) {
    setTimeout(() => {
      const auth = useAuth()
      if (!auth.ph) openRollover()
      else auth.whenSignedIn(openRollover)
    }, 700)
  }
}
