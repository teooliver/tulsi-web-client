import { Array, Equivalence, Number, Option, Schema, String } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import {
  Estimate,
  Label,
  type Task,
  type UpdateTask,
  User,
} from '../../../api/generated'
import { isValidEstimateText, parseEstimate } from '../../../domain/estimate'
import { ApiData } from '../../../ui/remoteData'
import { BoardWithColumns, ProjectField, initProjectField } from '../taskForm'

// MODEL

export const EDIT_TASK_BUTTON_ID = 'edit-task-button'
export const DRAWER_ID = 'edit-task-drawer'
export const TITLE_INPUT_ID = 'edit-task-title'
export const DESCRIPTION_INPUT_ID = 'edit-task-description'
export const PROJECT_PICKER_ID = 'edit-task-project'
export const ASSIGNEE_SELECT_ID = 'edit-task-assignee'
export const COLUMN_SELECT_ID = 'edit-task-column'
export const ESTIMATE_INPUT_ID = 'edit-task-estimate'
export const LABEL_CHECKBOX_ID_PREFIX = 'edit-task-label-'
export const KEEP_EDITING_BUTTON_ID = 'edit-task-keep-editing'
export const CANCEL_BUTTON_ID = 'edit-task-cancel'

/**
 * The values the Edit form changes. A Task can have no Project, Assignee,
 * Column or estimate. `labelIds` is a set: its order does not matter.
 */
export const TaskValues = Schema.Struct({
  title: Schema.String,
  description: Schema.String,
  maybeProjectId: Schema.Option(Schema.String),
  maybeAssigneeId: Schema.Option(Schema.String),
  maybeColumnId: Schema.Option(Schema.String),
  maybeEstimate: Schema.Option(Estimate),
  labelIds: Schema.Array(Schema.String),
})
export type TaskValues = typeof TaskValues.Type

export const taskValuesOf = (
  task: Task,
  labelIds: ReadonlyArray<string>,
): TaskValues =>
  TaskValues.make({
    title: task.title,
    description: task.description,
    maybeProjectId: Option.fromNullishOr(task.project_id),
    maybeAssigneeId: Option.fromNullishOr(task.assigned_to),
    maybeColumnId: Option.fromNullishOr(task.column_id),
    maybeEstimate: Option.fromNullishOr(task.estimate),
    labelIds,
  })

/** The Users, Labels and Columns the form picks from. */
export const Choices = Schema.Struct({
  users: Schema.Array(User),
  labels: Schema.Array(Label),
  boardsWithColumns: Schema.Array(BoardWithColumns),
})
export type Choices = typeof Choices.Type

export const ChoicesData = ApiData(Choices)
export type ChoicesData = ApiData<Choices>

/** Whether a Label change is attaching or detaching the Label. */
export const LabelChange = Schema.Literals(['Attach', 'Detach'])
export type LabelChange = typeof LabelChange.Type

/** A Label the API did not attach or detach. */
export const FailedLabelChange = Schema.Struct({
  labelId: Schema.String,
  labelChange: LabelChange,
  error: ApiError,
})
export type FailedLabelChange = typeof FailedLabelChange.Type

/**
 * Where saving is. `Saving` holds the values being sent. `PartlySaved`: the
 * title, description, Project, Assignee, Column and estimate saved, and so did some
 * Label changes, but not these.
 */
export const Saving = defineTaggedUnion({
  Idle: {},
  Saving: { values: TaskValues },
  Failed: { error: ApiError },
  PartlySaved: { failedLabelChanges: Schema.Array(FailedLabelChange) },
})
export type Saving = typeof Saving.Type

/**
 * The User is changing the form, or has asked to close it with unsaved
 * changes and is being asked whether to throw them away.
 */
export const Mode = defineTaggedUnion({
  Editing: {},
  ConfirmingDiscard: {},
})
export type Mode = typeof Mode.Type

/**
 * The Edit form for one Task. `saved` is what the API has, so the form can
 * tell what changed. After a partly failed save it holds what did save.
 */
export const Form = Schema.Struct({
  taskId: Schema.String,
  reference: Schema.String,
  saved: TaskValues,
  title: Schema.String,
  description: Schema.String,
  project: ProjectField,
  maybeAssigneeId: Schema.Option(Schema.String),
  maybeColumnId: Schema.Option(Schema.String),
  estimate: Schema.String,
  labelIds: Schema.Array(Schema.String),
  choices: ChoicesData.schema,
  saving: Saving,
  mode: Mode,
})
export type Form = typeof Form.Type

/**
 * The drawer holding the Edit form. `maybeForm` is none until the drawer first
 * opens. It is kept when the drawer closes, so the form stays in the drawer
 * while it slides out.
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

/** The form for a Task, filled in with its current values. */
export const formFor = (task: Task, labelIds: ReadonlyArray<string>): Form => {
  const saved = taskValuesOf(task, labelIds)
  return Form.make({
    taskId: task.id,
    reference: task.reference,
    saved,
    title: saved.title,
    description: saved.description,
    project: initProjectField(PROJECT_PICKER_ID, saved.maybeProjectId),
    maybeAssigneeId: saved.maybeAssigneeId,
    maybeColumnId: saved.maybeColumnId,
    estimate: Option.match(saved.maybeEstimate, {
      onNone: () => '',
      onSome: estimate => `${estimate}`,
    }),
    labelIds: saved.labelIds,
    choices: ChoicesData.Loading(),
    saving: Saving.Idle(),
    mode: Mode.Editing(),
  })
}

export const isOpen = (model: Model): boolean => model.drawer.isOpen

export const isSaving = (form: Form): boolean => form.saving._tag === 'Saving'

// CHANGES

/** What the User has in the form now. */
export const currentValues = (form: Form): TaskValues =>
  TaskValues.make({
    title: form.title,
    description: form.description,
    maybeProjectId: form.project.maybeProjectId,
    maybeAssigneeId: form.maybeAssigneeId,
    maybeColumnId: form.maybeColumnId,
    maybeEstimate: parseEstimate(form.estimate),
    labelIds: form.labelIds,
  })

/**
 * What a save sends: the changed fields for `PUT /tasks/{id}`, and the Labels
 * to attach and detach.
 */
export type Changes = Readonly<{
  taskChanges: UpdateTask
  attachLabelIds: ReadonlyArray<string>
  detachLabelIds: ReadonlyArray<string>
}>

const changedTo = <A>(
  isSame: Equivalence.Equivalence<A>,
  before: A,
  after: A,
): Option.Option<A> =>
  isSame(before, after) ? Option.none() : Option.some(after)

const changedSomeTo = (
  before: Option.Option<string>,
  after: Option.Option<string>,
): Option.Option<string> =>
  Option.flatMap(after, value =>
    Option.contains(before, value) ? Option.none() : Option.some(value),
  )

/**
 * The changes from `before` to `after`. The title and description are
 * compared and sent without surrounding whitespace. A Project or Column can
 * only be changed to another one, not taken away. The Assignee and the
 * estimate can be taken away, which sends `null`.
 */
export const changesBetween = (
  before: TaskValues,
  after: TaskValues,
): Changes => {
  const maybeTitle = changedTo(
    String.Equivalence,
    String.trim(before.title),
    String.trim(after.title),
  )
  const maybeDescription = changedTo(
    String.Equivalence,
    String.trim(before.description),
    String.trim(after.description),
  )
  const maybeProjectId = changedSomeTo(
    before.maybeProjectId,
    after.maybeProjectId,
  )
  const maybeColumnId = changedSomeTo(before.maybeColumnId, after.maybeColumnId)
  const maybeAssigneeId = changedTo(
    Option.makeEquivalence(String.Equivalence),
    before.maybeAssigneeId,
    after.maybeAssigneeId,
  )
  const maybeEstimate = changedTo(
    Option.makeEquivalence(Number.Equivalence),
    before.maybeEstimate,
    after.maybeEstimate,
  )
  return {
    taskChanges: {
      ...Option.match(maybeTitle, {
        onNone: () => ({}),
        onSome: title => ({ title }),
      }),
      ...Option.match(maybeDescription, {
        onNone: () => ({}),
        onSome: description => ({ description }),
      }),
      ...Option.match(maybeProjectId, {
        onNone: () => ({}),
        onSome: projectId => ({ project_id: projectId }),
      }),
      ...Option.match(maybeAssigneeId, {
        onNone: () => ({}),
        onSome: assigneeId => ({
          assigned_to: Option.getOrNull(assigneeId),
        }),
      }),
      ...Option.match(maybeColumnId, {
        onNone: () => ({}),
        onSome: columnId => ({ column_id: columnId }),
      }),
      ...Option.match(maybeEstimate, {
        onNone: () => ({}),
        onSome: estimate => ({ estimate: Option.getOrNull(estimate) }),
      }),
    },
    attachLabelIds: Array.difference(after.labelIds, before.labelIds),
    detachLabelIds: Array.difference(before.labelIds, after.labelIds),
  }
}

export const changesOf = (form: Form): Changes =>
  changesBetween(form.saved, currentValues(form))

export const hasChanges = (changes: Changes): boolean =>
  Array.isArrayNonEmpty(Object.keys(changes.taskChanges)) ||
  Array.isReadonlyArrayNonEmpty(changes.attachLabelIds) ||
  Array.isReadonlyArrayNonEmpty(changes.detachLabelIds)

/** An invalid estimate can't be saved, but the User did type it. */
export const hasUnsavedChanges = (form: Form): boolean =>
  !isValidEstimateText(form.estimate) || hasChanges(changesOf(form))

/**
 * Save is enabled when something changed, the title isn't empty, the
 * estimate is valid or blank and the form isn't already saving.
 */
export const canSave = (form: Form): boolean =>
  form.mode._tag === 'Editing' &&
  !isSaving(form) &&
  String.isNonEmpty(String.trim(form.title)) &&
  isValidEstimateText(form.estimate) &&
  hasUnsavedChanges(form)
