import type { StorageHistoryPoint } from '@/services/storage.types'
import { commonActions, configError, fmtAge, fmtAt, historyPoints } from '../format'

const GIB = 1024 ** 3
describe('storage display rules', () => {
  it('growth uses real points of one disk, in order, sampled with both ends kept', () => {
    const start = Date.now() - 1000 * 36e5
    const h: StorageHistoryPoint[] = Array.from({ length: 500 }, (_, i) => ({ at: new Date(start + i * 36e5).toISOString(), disk: 'ssd', used_bytes: (i + 1) * GIB }))
    const mixed: StorageHistoryPoint[] = [...h].reverse()
    mixed.push({ at: h[0].at, disk: 'hdd', used_bytes: 1 }, { at: h[0].at, disk: 'ssd', used_bytes: null })
    const p = historyPoints(mixed, 'ssd')
    expect(p).toHaveLength(40)
    expect([p[0].value, p.at(-1)!.value]).toEqual([1, 500])
    expect(historyPoints(h.slice(0, 1), 'ssd')).toHaveLength(1)
  })
  it('keeps the contract’s limits', () => {
    const c = { warn_percent: 80, critical_percent: 90, retention_days: 30 }
    expect(configError(c)).toBeNull()
    expect(configError({ ...c, warn_percent: 49 })).toBeTruthy()
    expect(configError({ ...c, critical_percent: 80 })).toBeTruthy()
    expect(configError({ ...c, critical_percent: 100 })).toBeTruthy()
    expect(configError({ ...c, retention_days: 366 })).toBeTruthy()
    expect(configError({ ...c, retention_days: '' as unknown as number })).toBeTruthy()
  })
  it('offers only actions all picked items share, and none with a protected one', () => {
    expect(commonActions([{ protected: false, actions: ['trash', 'move'] }, { protected: false, actions: ['move'] }])).toEqual(['move'])
    expect(commonActions([{ protected: false, actions: ['trash'] }, { protected: true, actions: ['trash'] }])).toEqual([])
  })
  it('unknown times stay unknown', () => {
    expect(fmtAt(null)).toBe('unknown')
    expect(fmtAge(null)).toBe('unknown')
  })
})
