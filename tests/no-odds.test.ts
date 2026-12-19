// The Paytable says what can happen and what it pays, never how likely it is (the owner's rule). The chances stay in the
// rules, the server and the admin.
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { paytableHtml } from '../src/paytable.js'
import { RULES } from '../server/legion-rules.ts'

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

describe('no winning odds for players', () => {
  const t = text(paytableHtml(RULES))
  it('the only percentages are sizes: HP, attack and growth', () => {
    const rest = t.replace(/\d+(\.\d+)?% (HP|attack|every stage)/g, '')
    expect(rest).not.toMatch(/\d\s*%/)
    expect(t).not.toMatch(/\bodds\b|\bchance\b|undefined|NaN/i)
  })
  it('still says what there is to win', () => {
    for (const s of ['Slime Lv4', 'Death Knight Lv8', 'Legion Strength', 'Green: heal', 'Purple: Feature Spin', 'Kill streak', 'A round pays at most']) expect(t).toContain(s)
  })
})
