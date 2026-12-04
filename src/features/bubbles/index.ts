import { provideActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useBubbles, BSTATES } from './store'
import { VoiceBus } from './voiceBus'

/** Registers this feature's actions (see AppActions) and wires the voice bus. */
export function install() {
  const ui = useUi()
  const b = useBubbles()
  provideActions({
    openVoice: (mode = 'expanded', listen = true) => b.openVoice(mode, listen),
    openAi: (taskId) => {
      if (taskId) ui.open('ai', { taskId })
    },
  })
  // Closing the expanded dialog (X, backdrop, Esc) keeps the conversation as the mini bar.
  ui.onClose('voice', () => {
    if (b.voice && b.voice.mode === 'expanded') b.vUpd({ mode: 'mini' })
  })
  // A real voice backend drives mood, barge-in and connection through window.BubblesVoice.
  VoiceBus.onState = (st) => {
    if (b.voice && BSTATES.includes(st)) b.vUpd({ st })
  }
  VoiceBus.onInterrupt = () => b.vInterrupt()
  VoiceBus.onConn = (c) => useSettings().set('voiceConn', c)
}
