import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Menu } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { TaskHistory as HistoryEvent } from '../../../api/generated'
import { HistoryNames } from '../../../domain/taskHistory'
import { TaskDetails } from './model'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchTask: {},
  SucceededFetchTask: {
    taskIdOrReference: Schema.String,
    taskDetails: TaskDetails,
  },
  FailedFetchTask: { taskIdOrReference: Schema.String, error: ApiError },
  CompletedWaitBeforeTaskLoadingNotice: { taskIdOrReference: Schema.String },
  GotActionsMenuMessage: { message: Menu.Message },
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
