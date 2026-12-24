import { Option, String } from 'effect'

import { type Estimate } from '../api/generated'

export const ESTIMATE_RULE = 'Story points: any number, such as 0.5 or 3.'

/**
 * Digits with an optional decimal part, after a point or a comma. The exponent
 * is for reading back very small or large estimates, which print as `1e-7`.
 */
const NUMBER_PATTERN = /^(\d+([.,]\d*)?|[.,]\d+)(e[+-]?\d+)?$/i

/**
 * The estimate a User typed, if it is one. Mirrors the backend's rule: any
 * number, 0 or more. A decimal comma works too.
 */
export const parseEstimate = (text: string): Option.Option<Estimate> => {
  const trimmed = String.trim(text)
  if (!NUMBER_PATTERN.test(trimmed)) {
    return Option.none()
  }
  const points = Number(trimmed.replace(',', '.'))
  return Number.isFinite(points) ? Option.some(points) : Option.none()
}

/** Whether the text can be sent: an estimate, or blank for no estimate. */
export const isValidEstimateText = (text: string): boolean =>
  String.isEmpty(String.trim(text)) || Option.isSome(parseEstimate(text))

/** An estimate in words, such as "3 points". */
export const estimateText = (estimate: Estimate): string =>
  estimate === 1 ? '1 point' : `${estimate} points`
