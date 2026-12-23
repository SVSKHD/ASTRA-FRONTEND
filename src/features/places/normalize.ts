/** Name folding shared by start-up code (index.ts) and the engine; kept tiny so the engine stays lazy. */
export const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const normName = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
