import { Option, Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Combobox } from '@foldkit/ui'

import { Project } from '../../../../api/generated'
import { ApiData } from '../../../../ui/remoteData'
import { Submission, canSubmitWith } from '../../../../ui/submission'

// MODEL

export const TITLE_INPUT_ID = 'new-task-title'
export const DESCRIPTION_INPUT_ID = 'new-task-description'
export const PROJECT_PICKER_ID = 'new-task-project'

/** The id of a Column's "+ Add Task" button. */
export const addTaskButtonId = (columnId: string): string =>
  `add-task-${columnId}`

/** The Projects a new Task can go into, fetched each time the form opens. */
export const ProjectChoices = ApiData(Schema.Array(Project))
export type ProjectChoices = ApiData<ReadonlyArray<Project>>

/**
 * At most one Column at a time shows the New Task form. Every Task needs a
 * Project, so `maybeProjectId` must be picked before the form can be sent.
 */
export const Model = defineTaggedUnion({
  Closed: {},
  Open: {
    columnId: Schema.String,
    title: Schema.String,
    description: Schema.String,
    projectChoices: ProjectChoices.schema,
    projectPicker: Combobox.Model,
    maybeProjectId: Schema.Option(Schema.String),
    submission: Submission,
  },
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model => Model.Closed()

/** The single-select Combobox the form picks a Project with, by Project id. */
export const ProjectPicker = Combobox.create<string>()

/** A Project picker with nothing typed or picked. */
export const initProjectPicker = (): Combobox.Model =>
  Combobox.init({ id: PROJECT_PICKER_ID })

/**
 * The form can be sent once it has a title and a Project and is not already
 * sending.
 */
export const canSubmit = (open: typeof Model.Open.Type): boolean =>
  Option.isSome(open.maybeProjectId) &&
  canSubmitWith(open.submission, [open.title])
