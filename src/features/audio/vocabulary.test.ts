import { describe, expect, it } from 'vitest'
import { guardChanges } from './vocabulary'
import { fmtElapsed } from './recorder'

const vocab = ['Astra', 'Aureon', 'XAUUSD', 'cTrader', 'MT5']

describe('guardChanges: a correction must never silently change names, dates or numbers', () => {
  it('passes a correction that only fixes wording', () => {
    expect(guardChanges('pls check astra build at 5 pm on 12/03', 'Please check the Astra build at 5 pm on 12/03.', vocab)).toEqual([])
  })
  it('flags a changed number, time or date', () => {
    expect(guardChanges('buy 2 lots at 2650.5', 'Buy 3 lots at 2650.5.', vocab)).toEqual(['2'])
    expect(guardChanges('meeting at 10:30 on 12/03', 'Meeting at 11:30 on 12/03.', vocab)).toEqual(['10:30'])
  })
  it('flags a project term the correction dropped or respelled', () => {
    expect(guardChanges('deploy aureon and check xauusd', 'Deploy Orion and check XAUUSD.', vocab)).toEqual(['Aureon'])
    expect(guardChanges('open ctrader', 'Open C-Trader.', vocab)).toEqual(['cTrader'])
  })
  it('ignores terms the speaker never said', () => {
    expect(guardChanges('hello there', 'Hello there.', vocab)).toEqual([])
  })
})

describe('fmtElapsed', () => {
  it('shows minutes and seconds', () => {
    expect(fmtElapsed(0)).toBe('0:00')
    expect(fmtElapsed(65_000)).toBe('1:05')
  })
})
