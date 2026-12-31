/**
 * Spelling of a course request, corrected before it is sent (LearnCreateCourseDialog shows the
 * result first). Works on this device: a list of common misspellings, and technology names from
 * Aureon's catalogue with two letters swapped or one missing ("pyhton", "javscript").
 * Anything less certain is left alone: "closure" must never become "Clojure".
 */
import { SPELL } from '@/features/bubbles/suggestions'

const LEARNING: Record<string, string> = {
  lern: 'learn', laern: 'learn', leran: 'learn', learnig: 'learning', begginer: 'beginner', beginer: 'beginner', begginner: 'beginner', advaned: 'advanced', advnaced: 'advanced',
  intermidiate: 'intermediate', intermediat: 'intermediate', programing: 'programming', progamming: 'programming', langauge: 'language', languge: 'language', algoritm: 'algorithm', algorithim: 'algorithm',
  algoritms: 'algorithms', databse: 'database', datbase: 'database', fuction: 'function', funtion: 'function', funtions: 'functions', architechture: 'architecture', architecure: 'architecture',
  baics: 'basics', bascis: 'basics', fundementals: 'fundamentals', fundamentels: 'fundamentals', knowlege: 'knowledge', knowledege: 'knowledge', exersise: 'exercise', excercise: 'exercise', excercises: 'exercises',
  developement: 'development', wiht: 'with', becuase: 'because', becasue: 'because', thier: 'their',
}
const like = (w: string, to: string) => (w.length > 1 && w === w.toUpperCase() ? to.toUpperCase() : w[0] !== w[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to)

/** two neighbouring letters swapped, or one inner letter missing */
export function slip(word: string, name: string): boolean {
  if (word === name) return false
  let i = 0
  while (i < word.length && word[i] === name[i]) i++
  if (word.length === name.length) return word[i] === name[i + 1] && word[i + 1] === name[i] && word.slice(i + 2) === name.slice(i + 2)
  // not the first or last letter: "panda" and "pandas" are both words
  return word.length === name.length - 1 && i > 0 && i < word.length && word.slice(i) === name.slice(i + 1)
}

export function correctRequest(text: string, names: string[] = []): { text: string; fixes: { from: string; to: string }[] } {
  const tech = names.filter((n) => /^[A-Za-z]{6,}$/.test(n))
  const known = new Set(tech.map((n) => n.toLowerCase()))
  const fixes: { from: string; to: string }[] = []
  // whole words only; links, paths, code and names with digits or dots stay as typed
  const out = text.replace(/(?<![\w./@`#-])[A-Za-z]{3,}(?![\w/@`#-]|\.\w)/g, (w) => {
    const l = w.toLowerCase()
    if (known.has(l)) return w
    const common = LEARNING[l] ?? SPELL[l]
    const hits = common || l.length < 5 ? [] : tech.filter((n) => slip(l, n.toLowerCase()))
    const to = common ? like(w, common) : hits.length === 1 ? hits[0] : w
    if (to !== w) fixes.push({ from: w, to })
    return to
  })
  return { text: out, fixes }
}
