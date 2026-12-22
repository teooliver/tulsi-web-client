import { Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { pageCount, pageOffset, parsePageNumber } from './paging'

describe('paging', () => {
  test('counts the pages a total fills', () => {
    expect([0, 1, 20, 21, 120].map(pageCount)).toEqual([1, 1, 1, 2, 6])
  })

  test('skips the items of the pages before', () => {
    expect([1, 2, 3].map(pageOffset)).toEqual([0, 20, 40])
  })

  test('reads only whole page numbers from 1', () => {
    expect(parsePageNumber('12')).toEqual(Option.some(12))
    for (const text of ['', '0', '-1', '1.5', '1e3', 'two', '9'.repeat(30)]) {
      expect(parsePageNumber(text)).toEqual(Option.none())
    }
  })
})
