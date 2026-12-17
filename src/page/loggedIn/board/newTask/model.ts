import { Option, Schema } from 'effect'

import { Combobox, Dialog } from '@foldkit/ui'

import { Project } from '../../../../api/generated'
import { ApiData } from '../../../../ui/remoteData'
import { Submission, canSubmitWith } from '../../../../ui/submission'

// MODEL

export const NEW_TASK_BUTTON_ID = 'new-task-button'
export const DRAWER_ID = 'new-task-drawer'
export const TITLE_INPUT_ID = 'new-task-title'
export const DESCRIPTION_INPUT_ID = 'new-task-description'
export const PROJECT_PICKER_ID = 'new-task-project'
export const COLUMN_SELECT_ID = 'new-task-column'

/** The key that opens the drawer on a Board. */
export const NEW_TASK_SHORTCUT = 'n'

/** The Projects a new Task can go into, fetched each time the drawer opens. */
export const ProjectChoices = ApiData(Schema.Array(Project))
export type ProjectChoices = ApiData<ReadonlyArray<Project>>

/**
 * What the User has filled in. Every Task needs a Project, so
 * `maybeProjectId` must be picked before the form can be sent.
 */
export const Form = Schema.Struct({
  columnId: Schema.String,
  title: Schema.String,
  description: Schema.String,
  projectChoices: ProjectChoices.schema,
  projectPicker: Combobox.Model,
  maybeProjectId: Schema.Option(Schema.String),
  submission: Submission,
})
export type Form = typeof Form.Type

/**
 * The drawer holding the New Task form. `maybeForm` is none until the drawer
 * first opens. It is not cleared when the drawer closes, so the form stays in
 * the drawer while it slides out. Opening the drawer starts a new form.
 */
export const Model = Schema.Struct({
  drawer: Dialog.Model,
  maybeForm: Schema.Option(Form),
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    drawer: Dialog.init({
      id: DRAWER_ID,
      isAnimated: true,
      focusSelector: `#${TITLE_INPUT_ID}`,
    }),
    maybeForm: Option.none(),
  })

/** The single-select Combobox the form picks a Project with, by Project id. */
export const ProjectPicker = Combobox.create<string>()

/** A Project picker with nothing typed or picked. */
export const initProjectPicker = (): Combobox.Model =>
  Combobox.init({ id: PROJECT_PICKER_ID })

/** An empty form that puts the Task into the given Column. */
export const emptyForm = (columnId: string): Form =>
  Form.make({
    columnId,
    title: '',
    description: '',
    projectChoices: ProjectChoices.Loading(),
    projectPicker: initProjectPicker(),
    maybeProjectId: Option.none(),
    submission: Submission.Idle(),
  })

/** Whether the drawer is open, so the User is filling in the form. */
export const isOpen = (model: Model): boolean => model.drawer.isOpen

/**
 * The form can be sent once it has a title and a Project and is not already
 * sending.
 */
export const canSubmit = (form: Form): boolean =>
  Option.isSome(form.maybeProjectId) &&
  canSubmitWith(form.submission, [form.title])
