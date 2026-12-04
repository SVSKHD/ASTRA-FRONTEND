/** Bubbles (the cloud mascot) moods. 'shy' covers its eyes while you type a password. */
export type BubbleState =
  | 'idle' | 'sleeping' | 'listening' | 'thinking' | 'analyzing' | 'speaking' | 'suggestion' | 'awaiting'
  | 'happy' | 'error' | 'disconnected' | 'interrupted' | 'concerned' | 'shy'
