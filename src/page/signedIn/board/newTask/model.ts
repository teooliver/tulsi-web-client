import { Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Combobox } from '@foldkit/ui'

import { ApiError } from '../../../../api/client'
import { Project } from '../../../../api/generated'
import { Submission, canSubmitWith } from '../../../../ui/submission'

// MODEL

export const TITLE_INPUT_ID = 'new-task-title'
export const DESCRIPTION_INPUT_ID = 'new-task-description'
export const PROJECT_PICKER_ID = 'new-task-project'

/** The id of a Column's "+ Add Task" button. */
export const addTaskButtonId = (columnId: string): string =>
  `add-task-${columnId}`

/** The Projects a new Task can go into, fetched each time the form opens. */
export const ProjectChoices = defineTaggedUnion({
  Loading: {},
  Failed: { error: ApiError },
  Loaded: { projects: Schema.Array(Project) },
})
export type ProjectChoices = typeof ProjectChoices.Type

/**
 * At most one Column at a time shows the New Task form. Its Project is
 * optional: `maybeProjectId` stays empty unless one is picked.
 */
export const Model = defineTaggedUnion({
  Closed: {},
  Open: {
    columnId: Schema.String,
    title: Schema.String,
    description: Schema.String,
    projectChoices: ProjectChoices,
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

/** A Project picker with nothing typed or picked; picking again clears it. */
export const initProjectPicker = (): Combobox.Model =>
  Combobox.init({ id: PROJECT_PICKER_ID, nullable: true })

/** The form can be sent once it has a title and is not already sending. */
export const canSubmit = (open: typeof Model.Open.Type): boolean =>
  canSubmitWith(open.submission, [open.title])
