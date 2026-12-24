import { Option, Schema } from 'effect'

import { Dialog } from '@foldkit/ui'

import { isValidEstimateText } from '../../../../domain/estimate'
import { Submission, canSubmitWith } from '../../../../ui/submission'
import { ProjectField, initProjectField } from '../../taskForm'

// MODEL

export const NEW_TASK_BUTTON_ID = 'new-task-button'
export const DRAWER_ID = 'new-task-drawer'
export const TITLE_INPUT_ID = 'new-task-title'
export const DESCRIPTION_INPUT_ID = 'new-task-description'
export const PROJECT_PICKER_ID = 'new-task-project'
export const COLUMN_SELECT_ID = 'new-task-column'
export const ESTIMATE_INPUT_ID = 'new-task-estimate'

/** The key that opens the drawer on a Board. */
export const NEW_TASK_SHORTCUT = 'n'

/**
 * What the User has filled in. Every Task needs a Project, so one must be
 * picked before the form can be sent.
 */
export const Form = Schema.Struct({
  columnId: Schema.String,
  title: Schema.String,
  description: Schema.String,
  project: ProjectField,
  estimate: Schema.String,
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

/** An empty form that puts the Task into the given Column. */
export const emptyForm = (columnId: string): Form =>
  Form.make({
    columnId,
    title: '',
    description: '',
    project: initProjectField(PROJECT_PICKER_ID, Option.none()),
    estimate: '',
    submission: Submission.Idle(),
  })

/** Whether the drawer is open, so the User is filling in the form. */
export const isOpen = (model: Model): boolean => model.drawer.isOpen

/**
 * The form can be sent once it has a title and a Project, its estimate is
 * valid or blank, and it is not already sending.
 */
export const canSubmit = (form: Form): boolean =>
  Option.isSome(form.project.maybeProjectId) &&
  isValidEstimateText(form.estimate) &&
  canSubmitWith(form.submission, [form.title])
