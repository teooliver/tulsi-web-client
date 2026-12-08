import { describe, expect, test } from 'vitest'

import { ApiError } from '../api/client'
import {
  NETWORK_ERROR,
  Submission,
  UNEXPECTED_ERROR,
  canSubmitWith,
  recordFailure,
  submissionErrorText,
} from './submission'

describe('canSubmitWith', () => {
  test('is true when every required value has text and nothing is sending', () => {
    expect(canSubmitWith(Submission.Idle(), ['Roadmap', 'x'])).toBe(true)
  })

  test('is true again after a failure', () => {
    const failed = Submission.Failed({ error: ApiError.ServerError() })
    expect(canSubmitWith(failed, ['Roadmap'])).toBe(true)
  })

  test('is false when a required value is empty or only whitespace', () => {
    expect(canSubmitWith(Submission.Idle(), ['Roadmap', ''])).toBe(false)
    expect(canSubmitWith(Submission.Idle(), ['  \n '])).toBe(false)
  })

  test('is false while the form is sending', () => {
    expect(canSubmitWith(Submission.Submitting(), ['Roadmap'])).toBe(false)
  })

  test('is true with no required values', () => {
    expect(canSubmitWith(Submission.Idle(), [])).toBe(true)
  })
})

describe('recordFailure', () => {
  const error = ApiError.ServerError()

  test('records the failure of the request being sent', () => {
    expect(recordFailure(Submission.Submitting(), error)).toEqual(
      Submission.Failed({ error }),
    )
  })

  test('ignores a failure that arrives when nothing is being sent', () => {
    const idle = Submission.Idle()
    expect(recordFailure(idle, error)).toBe(idle)

    const failed = Submission.Failed({ error: ApiError.NetworkError() })
    expect(recordFailure(failed, error)).toBe(failed)
  })
})

describe('submissionErrorText', () => {
  test('shows the message of a bad request', () => {
    const error = ApiError.BadRequest({ message: 'Name is too long.' })
    expect(submissionErrorText(error)).toBe('Name is too long.')
  })

  test('explains a network error', () => {
    expect(submissionErrorText(ApiError.NetworkError())).toBe(NETWORK_ERROR)
  })

  test('falls back to a generic message for everything else', () => {
    const errors = [
      ApiError.Unauthorized(),
      ApiError.NotFound(),
      ApiError.Conflict(),
      ApiError.ServerError(),
      ApiError.InvalidResponse(),
    ]
    for (const error of errors) {
      expect(submissionErrorText(error)).toBe(UNEXPECTED_ERROR)
    }
  })

  test('uses an override for its kind of error and the defaults otherwise', () => {
    const overrides = { NotFound: () => 'This Column no longer exists.' }
    expect(submissionErrorText(ApiError.NotFound(), overrides)).toBe(
      'This Column no longer exists.',
    )
    expect(submissionErrorText(ApiError.NetworkError(), overrides)).toBe(
      NETWORK_ERROR,
    )
  })
})
