import { Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Submission, canSubmitWith } from '../../../../ui/submission'

// MODEL

export const NAME_INPUT_ID = 'new-column-name'

export const Model = defineTaggedUnion({
  Closed: {},
  Open: { name: Schema.String, submission: Submission },
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model => Model.Closed()

/** The form can be sent once it has a name and is not already sending. */
export const canSubmit = (open: typeof Model.Open.Type): boolean =>
  canSubmitWith(open.submission, [open.name])
