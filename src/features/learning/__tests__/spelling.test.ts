import { describe, expect, it } from 'vitest'
import { correctRequest } from '../courses/spelling'

const TECH = ['Python', 'JavaScript', 'Clojure', 'Scala', 'Spring', 'Pandas', 'Kubernetes', 'C++', 'Next.js']
const fix = (s: string) => correctRequest(s, TECH).text

describe('course request spelling', () => {
  it('corrects common misspellings and technology names', () => {
    expect(fix('Lern pyhton basics')).toBe('Learn Python basics')
    expect(fix('teh begginer guide to javscript and kuberentes')).toBe('the beginner guide to JavaScript and Kubernetes')
    expect(correctRequest('lern Rust', TECH).fixes).toEqual([{ from: 'lern', to: 'learn' }])
  })
  it('leaves real words, exact names, links and code alone', () => {
    for (const s of ['closure and scale in a sprint', 'the red panda', 'python and JavaScript', 'see https://x.dev/teh/pyhton', 'use `teh` in teh.py', 'Next.js and C++']) expect(fix(s)).toBe(s)
  })
})
