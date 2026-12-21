import { Array, Effect, Option, Schema } from 'effect'
import { Command, Dom } from 'foldkit'

import {
  type ApiError,
  type AuthorizedApi,
  authorizedApi,
  catchApiError,
  failWithApiError,
} from '../../../api/client'
import { Task, UpdateTask } from '../../../api/generated'
import { fetchBoardsWithColumns } from '../taskForm'
import { Message } from './message'
import {
  CANCEL_BUTTON_ID,
  Choices,
  EDIT_TASK_BUTTON_ID,
  FailedLabelChange,
  KEEP_EDITING_BUTTON_ID,
  type LabelChange,
} from './model'

/**
 * Focuses the "Edit" button before the drawer opens. The drawer gives focus
 * back to whatever had it when it opened, and a click does not focus a button
 * in every browser.
 */
export const FocusEditButton = Command.define('FocusEditButton', {
  args: { task: Task, labelIds: Schema.Array(Schema.String) },
  messages: [Message.CompletedFocusEditButton],
  execute: ({ task, labelIds }) =>
    Dom.focus(`#${EDIT_TASK_BUTTON_ID}`).pipe(
      Effect.ignore,
      Effect.as(Message.CompletedFocusEditButton({ task, labelIds })),
    ),
})

export const FocusKeepEditing = Command.define('FocusKeepEditing', {
  messages: [Message.CompletedFocusKeepEditing],
  execute: Dom.focus(`#${KEEP_EDITING_BUTTON_ID}`).pipe(
    Effect.ignore,
    Effect.as(Message.CompletedFocusKeepEditing()),
  ),
})

export const FocusCancelButton = Command.define('FocusCancelButton', {
  messages: [Message.CompletedFocusCancelButton],
  execute: Dom.focus(`#${CANCEL_BUTTON_ID}`).pipe(
    Effect.ignore,
    Effect.as(Message.CompletedFocusCancelButton()),
  ),
})

export const FetchProjects = Command.define('FetchProjects', {
  messages: [Message.SucceededFetchProjects, Message.FailedFetchProjects],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const projects = yield* api.listProjects(undefined)
    return Message.SucceededFetchProjects({ projects })
  }).pipe(catchApiError(error => Message.FailedFetchProjects({ error }))),
})

/** Every User, Label and Column, for the form to pick from. */
export const FetchChoices = Command.define('FetchChoices', {
  messages: [Message.SucceededFetchChoices, Message.FailedFetchChoices],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const choices = yield* Effect.all(
      {
        users: api.listUsers(undefined),
        labels: api.listLabels(undefined),
        boardsWithColumns: fetchBoardsWithColumns(api),
      },
      { concurrency: 'unbounded' },
    )
    return Message.SucceededFetchChoices({ choices: Choices.make(choices) })
  }).pipe(catchApiError(error => Message.FailedFetchChoices({ error }))),
})

// SAVE

/** Stays under the browser's limit of parallel requests to one host. */
const LABEL_CHANGE_CONCURRENCY = 4

const updateTask = (
  api: AuthorizedApi,
  taskId: string,
  taskChanges: UpdateTask,
): Effect.Effect<Option.Option<Task>, ApiError> =>
  Array.isArrayEmpty(Object.keys(taskChanges))
    ? Effect.succeed(Option.none())
    : api
        .updateTask(taskId, { payload: taskChanges })
        .pipe(Effect.map(Option.some), Effect.catch(failWithApiError))

/**
 * Attaches or detaches one Label. Detaching a Label that isn't attached is
 * NotFound, which already gives what the User asked for.
 */
const changeLabel = (
  api: AuthorizedApi,
  taskId: string,
  labelId: string,
  labelChange: LabelChange,
): Effect.Effect<Option.Option<FailedLabelChange>> =>
  (labelChange === 'Attach'
    ? api.attachLabelToTask(taskId, labelId, undefined)
    : api.detachLabelFromTask(taskId, labelId, undefined)
  ).pipe(
    Effect.catch(failWithApiError),
    Effect.catchTag('NotFound', error =>
      labelChange === 'Detach' ? Effect.void : Effect.fail(error),
    ),
    Effect.as(Option.none()),
    Effect.catch(error =>
      Effect.succeed(
        Option.some(FailedLabelChange.make({ labelId, labelChange, error })),
      ),
    ),
  )

const labelChangesOf = (
  labelIds: ReadonlyArray<string>,
  labelChange: LabelChange,
): ReadonlyArray<Readonly<{ labelId: string; labelChange: LabelChange }>> =>
  Array.map(labelIds, labelId => ({ labelId, labelChange }))

/**
 * Saves the changed fields with one `PUT /tasks/{id}`, then attaches and
 * detaches Labels one request each. These are not one transaction: when the
 * `PUT` fails nothing saved, but a Label change can fail after the rest saved.
 */
export const SaveTask = Command.define('SaveTask', {
  args: {
    taskId: Schema.String,
    taskChanges: UpdateTask,
    attachLabelIds: Schema.Array(Schema.String),
    detachLabelIds: Schema.Array(Schema.String),
  },
  messages: [
    Message.SucceededSaveTask,
    Message.PartlyFailedSaveTask,
    Message.FailedSaveTask,
  ],
  execute: ({ taskId, taskChanges, attachLabelIds, detachLabelIds }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const maybeTask = yield* updateTask(api, taskId, taskChanges)
      const labelChanges = [
        ...labelChangesOf(attachLabelIds, 'Attach'),
        ...labelChangesOf(detachLabelIds, 'Detach'),
      ]
      const failedLabelChanges = Array.getSomes(
        yield* Effect.forEach(
          labelChanges,
          ({ labelId, labelChange }) =>
            changeLabel(api, taskId, labelId, labelChange),
          { concurrency: LABEL_CHANGE_CONCURRENCY },
        ),
      )
      return Array.match(failedLabelChanges, {
        onEmpty: () => Message.SucceededSaveTask({ taskId, maybeTask }),
        onNonEmpty: failed =>
          Message.PartlyFailedSaveTask({
            taskId,
            maybeTask,
            failedLabelChanges: failed,
          }),
      })
    }).pipe(catchApiError(error => Message.FailedSaveTask({ taskId, error }))),
})
