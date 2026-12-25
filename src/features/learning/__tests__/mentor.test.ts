import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSpeaker, speakable, takeSentences, voicesFor } from '../speech'
import { mentorMessage, parseMarkers, stripMarkers } from '../mentor'

describe('speech', () => {
  it('speaks whole sentences as they arrive, never inside a code fence', () => {
    expect(takeSentences('Map returns a new array. It does not')).toEqual([['Map returns a new array.'], 'It does not'])
    expect(takeSentences('Try this:\n\n```js\nconst a = 1.')).toEqual([['Try this:'], '```js\nconst a = 1.'])
    expect(takeSentences('One! Two? Three')[0]).toEqual(['One!', 'Two?'])
    expect(takeSentences('తెలుగు వాక్యం। next')[0]).toEqual(['తెలుగు వాక్యం।'])
  })
  it('does not read code, markers or Markdown aloud', () => {
    expect(speakable('Look at [[line:3]] **this**:\n```js\nx.map(f)\n```\nDone.')).toBe('Look at line 3 this: (code on screen) Done.')
    expect(speakable('Use `map` here')).toBe('Use map here')
    expect(speakable('See [[lines:2-4]] and [[part:call-stack]].')).toBe('See lines 2 to 4 and call stack.')
    expect(speakable('```\ncode\n```', 'te')).toContain('కోడ్')
  })
  it('lists only voices of the language (no fake Telugu)', () => {
    const v = (name: string, lang: string, localService = true) => ({ name, lang, localService }) as SpeechSynthesisVoice
    const all = [v('Samantha', 'en-US'), v('Google UK', 'en-GB', false), v('Lekha', 'hi-IN')]
    expect(voicesFor('en', all).map((x) => x.name)).toEqual(['Samantha', 'Google UK'])
    expect(voicesFor('te', all)).toEqual([])
    expect(voicesFor('te', [...all, v('Telugu', 'te-IN')]).map((x) => x.name)).toEqual(['Telugu'])
  })
})

describe('speaker', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('queues sentences and stops at once when interrupted', () => {
    const spoken: string[] = []
    let cancelled = 0
    class U {
      voice: unknown = null
      lang = ''
      onend: (() => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', U)
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: (u: U) => spoken.push(u.text), cancel: () => cancelled++ })
    const s = createSpeaker()
    s.begin('en', null)
    s.feed('First sentence. Sec')
    expect(spoken).toEqual(['First sentence.'])
    expect(s.st.speaking).toBe(true)
    s.feed('ond one. Third')
    s.stop()
    expect(cancelled).toBeGreaterThan(0)
    expect(s.st.speaking).toBe(false)
    s.flush()
    expect(spoken).toEqual(['First sentence.', 'Second one.'])
  })
})

describe('mentor answers', () => {
  it('turns markers into chips and readable text', () => {
    const t = 'See [[lines:2-3]] and [[part:call-stack]].'
    expect(parseMarkers(t)).toEqual([{ kind: 'lines', ref: '2-3' }, { kind: 'part', ref: 'call-stack' }])
    expect(stripMarkers(t)).toBe('See ‹line 2-3› and ‹call-stack›.')
  })
  it('explains refusals in plain words', () => {
    expect(mentorMessage('exam_mode', 'x')).toMatch(/No help during an assessment/)
    expect(mentorMessage('budget_exceeded', 'x')).toMatch(/LEARNING_AI_BUDGET_USD/)
    expect(mentorMessage(null, 'fallback')).toBe('fallback')
  })
})

import { segments } from '../mentor'
describe('answer segments', () => {
  it('splits text, code (also unfinished) and markers', () => {
    expect(segments('See [[line:2]] here.\n\n```js\nconst a = 1\n```\nDone.')).toEqual([
      { t: 'text', text: 'See ' }, { t: 'mark', m: { kind: 'line', ref: '2' } }, { t: 'text', text: ' here.' },
      { t: 'code', lang: 'js', text: 'const a = 1' }, { t: 'text', text: 'Done.' },
    ])
    expect(segments('Try:\n```py\nfor x in')).toEqual([{ t: 'text', text: 'Try:' }, { t: 'code', lang: 'py', text: 'for x in' }])
  })
})
