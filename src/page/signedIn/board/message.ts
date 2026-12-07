import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Board, Task } from '../../../api/generated'
import { BoardColumn } from '../../../domain/board'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchBoard: {},
  ClickedDismissFailedMove: {},
  SelectedTask: { taskId: Schema.String },
  CompletedNavigateToBoardTask: {},
  SucceededFetchBoard: {
    board: Board,
    boardColumns: Schema.Array(BoardColumn),
  },
  FailedFetchBoard: { boardId: Schema.String, error: ApiError },
  GotTaskDragMessage: { message: TaskDrag.Message },
  GotKeyboardControlsMessage: { message: Popover.Message },
  GotNewTaskMessage: { message: NewTask.Message },
  PressedKeyboardControlsShortcut: {},
  SucceededMoveTask: { task: Task },
  FailedMoveTask: {
    taskId: Schema.String,
    fromColumnId: Schema.String,
    fromIndex: Schema.Number,
    error: ApiError,
  },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  ExpiredSession: {},
})
export type OutMessage = typeof OutMessage.Type
