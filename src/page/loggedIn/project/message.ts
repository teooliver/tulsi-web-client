import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../api/client'
import { ShownTasks } from '../../../domain/shownTasks'
import { BoardWithColumns } from '../taskForm'
import { ProjectDetails } from './model'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchProject: {},
  SucceededFetchProject: {
    projectId: Schema.String,
    projectDetails: ProjectDetails,
  },
  FailedFetchProject: {
    projectId: Schema.String,
    shownTasks: ShownTasks,
    error: ApiError,
  },
  CompletedWaitBeforeProjectLoadingNotice: { projectId: Schema.String },
  UpdatedSearch: { value: Schema.String },
  SubmittedSearch: {},
  SelectedBoard: { boardId: Schema.String },
  SelectedColumn: { columnId: Schema.String },
  ClickedRetryFetchBoards: {},
  SucceededFetchBoards: { boardsWithColumns: Schema.Array(BoardWithColumns) },
  FailedFetchBoards: { error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  /** The link should name these Tasks, which loads them. */
  ChangedShownTasks: { projectId: Schema.String, shownTasks: ShownTasks },
})
export type OutMessage = typeof OutMessage.Type
