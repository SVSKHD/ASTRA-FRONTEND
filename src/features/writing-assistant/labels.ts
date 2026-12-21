import type { Category, RewriteAction } from './types'

export const CATEGORY_LABEL: Record<Category, string> = {
  spelling: 'Spelling',
  grammar: 'Grammar',
  punctuation: 'Punctuation',
  capitalization: 'Capitalisation',
  clarity: 'Clearer sentence',
  style: 'Style',
  rewrite: 'Rewrite',
}

export const REWRITES: { k: RewriteAction; l: string; i: string }[] = [
  { k: 'clarity', l: 'Make it clearer', i: 'lightbulb' },
  { k: 'professional', l: 'More professional', i: 'work' },
  { k: 'concise', l: 'More concise', i: 'compress' },
  { k: 'expand', l: 'Expand', i: 'expand' },
  { k: 'tone', l: 'Friendlier tone', i: 'sentiment_satisfied' },
]
