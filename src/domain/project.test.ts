import { Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { isValidPrefix, prefixProblem, suggestPrefix } from './project'

describe('Prefix', () => {
  test.each(['WE', 'WEB', 'WEB2', 'ABCDE', 'A1'])('%s is valid', prefix => {
    expect(isValidPrefix(prefix)).toBe(true)
  })

  test.each(['', 'W', 'ABCDEF', 'web', '1AB', 'WE-B', 'WÉB'])(
    '%s is not valid',
    prefix => {
      expect(prefixProblem(prefix)).toEqual(
        Option.some(
          'A Prefix is 2–5 capital letters or digits, starting with a letter.',
        ),
      )
    },
  )

  test('TUL is reserved for Tickets', () => {
    expect(prefixProblem('TUL')).toEqual(
      Option.some('TUL is reserved for Tickets. Pick another Prefix.'),
    )
  })
})

describe('suggestPrefix', () => {
  test.each([
    ['Website', 'WEBS'],
    ['Web', 'WEB'],
    ['Web ', 'WEB'],
    ['Mobile App', 'MA'],
    ['  mobile   app  ', 'MA'],
    ['Web 2', 'W2'],
    ['The Big Data Lake Project Plan', 'TBDLP'],
    ['Café', 'CAFE'],
    ['2026 Launch', 'LAUN'],
    ['Q&A', 'QA'],
  ])('suggests a Prefix for %s', (name, prefix) => {
    expect(suggestPrefix(name)).toBe(prefix)
  })

  test.each(['', '   ', 'X', '42', 'T U L', 'Tul'])(
    'suggests nothing for %j',
    name => {
      expect(suggestPrefix(name)).toBe('')
    },
  )
})
