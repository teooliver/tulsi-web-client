import { Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { estimateText, isValidEstimateText, parseEstimate } from './estimate'

describe('parseEstimate', () => {
  test.each([
    ['0', 0],
    ['0.1', 0.1],
    ['0.25', 0.25],
    ['0.5', 0.5],
    ['.5', 0.5],
    ['0,5', 0.5],
    ['1.5', 1.5],
    ['1.50', 1.5],
    [' 4 ', 4],
    ['100.5', 100.5],
    ['1e-7', 1e-7],
    ['1e+21', 1e21],
  ])('reads "%s"', (text, estimate) => {
    expect(parseEstimate(text)).toEqual(Option.some(estimate))
    expect(isValidEstimateText(text)).toBe(true)
  })

  test.each(['-1', '-0.1', '.', 'e1', '1e999', 'three', '1.5.0', '1,000.5'])(
    'refuses "%s"',
    text => {
      expect(parseEstimate(text)).toEqual(Option.none())
      expect(isValidEstimateText(text)).toBe(false)
    },
  )

  test('blank is valid, and means no estimate', () => {
    expect(parseEstimate('  ')).toEqual(Option.none())
    expect(isValidEstimateText('  ')).toBe(true)
  })
})

test('estimateText is only singular for 1', () => {
  expect([0.5, 1, 1.5].map(estimateText)).toEqual([
    '0.5 points',
    '1 point',
    '1.5 points',
  ])
})
