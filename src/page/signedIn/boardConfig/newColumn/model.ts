import { Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Submission } from '../../../../ui/submission'

// MODEL

export const NAME_INPUT_ID = 'new-column-name'

export const Model = defineTaggedUnion({
  Closed: {},
  Open: { name: Schema.String, submission: Submission },
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model => Model.Closed()
