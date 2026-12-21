import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Dialog, Menu } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { TaskHistory as HistoryEvent, Task } from '../../../api/generated'
import { HistoryNames } from '../../../domain/taskHistory'
import { TaskDetails } from './model'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchTask: {},
  ClickedEditTask: {},
  SucceededFetchTask: {
    taskIdOrReference: Schema.String,
    taskDetails: TaskDetails,
  },
  FailedFetchTask: { taskIdOrReference: Schema.String, error: ApiError },
  CompletedWaitBeforeTaskLoadingNotice: { taskIdOrReference: Schema.String },
  GotActionsMenuMessage: { message: Menu.Message },
  CompletedFocusActionsButton: {},
  GotDeleteDialogMessage: { message: Dialog.Message },
  ClickedConfirmDelete: {},
  SucceededDeleteTask: {
    taskId: Schema.String,
    maybeBoardId: Schema.Option(Schema.String),
  },
  FailedDeleteTask: { taskId: Schema.String, error: ApiError },
  ClickedRetryFetchHistory: {},
  ClickedShowOlderHistory: {},
  SucceededFetchHistory: {
    taskId: Schema.String,
    historyEvents: Schema.Array(HistoryEvent),
    historyNames: HistoryNames,
  },
  FailedFetchHistory: { taskId: Schema.String, error: ApiError },
  CompletedWaitBeforeHistoryLoadingNotice: { taskId: Schema.String },
  SucceededFetchOlderHistory: {
    taskId: Schema.String,
    historyEvents: Schema.Array(HistoryEvent),
  },
  FailedFetchOlderHistory: { taskId: Schema.String, error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

/**
 * `RequestedEditTask`: the User asked to edit the shown Task, which has the
 * given Labels. `DeletedTask`: the shown Task was deleted. It was on the given
 * Board, or on none.
 */
export const OutMessage = defineMessageUnion({
  RequestedEditTask: { task: Task, labelIds: Schema.Array(Schema.String) },
  DeletedTask: {
    taskId: Schema.String,
    maybeBoardId: Schema.Option(Schema.String),
  },
})
export type OutMessage = typeof OutMessage.Type
