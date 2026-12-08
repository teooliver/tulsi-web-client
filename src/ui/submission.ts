import { Array, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'
import { defineTaggedUnion } from 'foldkit/schema'

import { ApiError } from '../api/client'
import { formErrorView } from './form'

/**
 * Where a form's request is: not sent, being sent, or failed. A form returns
 * to Idle (or closes) when its request succeeds.
 */
export const Submission = defineTaggedUnion({
  Idle: {},
  Submitting: {},
  Failed: { error: ApiError },
})
export type Submission = typeof Submission.Type

export const UNEXPECTED_ERROR = 'Something went wrong. Please try again.'
export const NETWORK_ERROR =
  "Can't reach Tulsi right now. Check your connection and try again."

export const isSubmitting = (submission: Submission): boolean =>
  submission._tag === 'Submitting'

/**
 * A form can be sent when every required value has text other than whitespace
 * and its previous request is not still being sent.
 */
export const canSubmitWith = (
  submission: Submission,
  required: ReadonlyArray<string>,
): boolean =>
  !isSubmitting(submission) &&
  Array.every(required, value => String.isNonEmpty(String.trim(value)))

/**
 * Records a failed request, but only while it is the one being sent: a failure
 * that arrives after the form was reset, closed or already failed is ignored.
 */
export const recordFailure = (
  submission: Submission,
  error: ApiError,
): Submission =>
  isSubmitting(submission) ? Submission.Failed({ error }) : submission

type ErrorTexts = {
  readonly [Tag in ApiError['_tag']]: (
    error: Extract<ApiError, { readonly _tag: Tag }>,
  ) => string
}

/** Replaces the text shown for some kinds of error. */
export type ErrorTextOverrides = Partial<ErrorTexts>

const defaultErrorTexts: ErrorTexts = {
  BadRequest: ({ message }) => message,
  NetworkError: () => NETWORK_ERROR,
  Unauthorized: () => UNEXPECTED_ERROR,
  NotFound: () => UNEXPECTED_ERROR,
  Conflict: () => UNEXPECTED_ERROR,
  ServerError: () => UNEXPECTED_ERROR,
  InvalidResponse: () => UNEXPECTED_ERROR,
}

/** The text a form shows for a failed request. */
export const submissionErrorText = (
  error: ApiError,
  overrides: ErrorTextOverrides = {},
): string => ApiError.match(error, { ...defaultErrorTexts, ...overrides })

/** The form's error alert when its request failed, otherwise nothing. */
export const submissionErrorView = <Message>(
  submission: Submission,
  h: HtmlBuilder<Message>,
  overrides: ErrorTextOverrides = {},
): Html =>
  Submission.match(submission, {
    Failed: ({ error }) =>
      formErrorView(submissionErrorText(error, overrides), h),
    Idle: () => h.empty,
    Submitting: () => h.empty,
  })
