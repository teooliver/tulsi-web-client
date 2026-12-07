import { Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Submission } from '../../../../ui/submission'

// MODEL

export const TITLE_INPUT_ID = 'new-task-title'
export const DESCRIPTION_INPUT_ID = 'new-task-description'

/** The id of a Column's "+ Add Task" button. */
export const addTaskButtonId = (columnId: string): string =>
  `add-task-${columnId}`

/** At most one Column at a time shows the New Task form. */
export const Model = defineTaggedUnion({
  Closed: {},
  Open: {
    columnId: Schema.String,
    title: Schema.String,
    description: Schema.String,
    submission: Submission,
  },
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model => Model.Closed()
