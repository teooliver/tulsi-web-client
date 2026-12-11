import { Option, Schema } from 'effect'
import { AsyncData } from 'foldkit'
import { defineTaggedUnion } from 'foldkit/schema'

import { Dialog } from '@foldkit/ui'

import { Project } from '../../../api/generated'
import { isValidPrefix } from '../../../domain/project'
import { ApiData } from '../../../ui/remoteData'
import { Submission, canSubmitWith } from '../../../ui/submission'

// MODEL

export const DIALOG_ID = 'edit-project-dialog'
export const NAME_FIELD_ID = 'edit-project-name'
export const PREFIX_FIELD_ID = 'edit-project-prefix'
export const DESCRIPTION_FIELD_ID = 'edit-project-description'

/**
 * Whether the Project has Tasks, which fixes its Prefix. Fetched each time the
 * dialog opens.
 */
export const TasksCheck = ApiData(Schema.Boolean)
export type TasksCheck = ApiData<boolean>

/** The dialog either edits the Project or asks to confirm deleting it. */
export const Mode = defineTaggedUnion({
  Editing: { submission: Submission },
  ConfirmingDelete: { deletion: Submission },
})
export type Mode = typeof Mode.Type

export const Form = defineTaggedUnion({
  Closed: {},
  Open: {
    project: Project,
    name: Schema.String,
    prefix: Schema.String,
    description: Schema.String,
    tasksCheck: TasksCheck.schema,
    mode: Mode,
  },
})
export type Form = typeof Form.Type
export type OpenForm = typeof Form.Open.Type

/** One dialog edits whichever Project was picked last. */
export const Model = Schema.Struct({
  dialog: Dialog.Model,
  form: Form,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    dialog: Dialog.init({
      id: DIALOG_ID,
      focusSelector: `#${NAME_FIELD_ID}`,
    }),
    form: Form.Closed(),
  })

export const openFor = (project: Project): OpenForm =>
  Form.Open.make({
    project,
    name: project.name,
    prefix: project.prefix,
    description: project.description,
    tasksCheck: TasksCheck.Loading(),
    mode: Mode.Editing({ submission: Submission.Idle() }),
  })

/** The Prefix can change only once we know the Project has no Tasks. */
export const canChangePrefix = (form: OpenForm): boolean =>
  Option.contains(AsyncData.getData(form.tasksCheck), false)

export const hasKnownTasks = (form: OpenForm): boolean =>
  Option.contains(AsyncData.getData(form.tasksCheck), true)

/**
 * The form can be sent once it has a name and a valid Prefix and is not
 * already sending.
 */
export const canSubmit = (form: OpenForm): boolean =>
  form.mode._tag === 'Editing' &&
  isValidPrefix(form.prefix) &&
  canSubmitWith(form.mode.submission, [form.name])
