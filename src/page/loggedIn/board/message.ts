import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Task, User } from '../../../api/generated'
import { BoardLayout } from '../../../domain/boardLayout'
import * as BoardDetail from '../boardDetail'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedDismissFailedMove: {},
  SelectedTask: { reference: Schema.String, layout: BoardLayout },
  CompletedNavigateToBoardTask: {},
  ClickedRetryFetchBoard: {},
  GotBoardDetailMessage: { message: BoardDetail.Message },
  GotTaskDragMessage: { message: TaskDrag.Message },
  GotKeyboardControlsMessage: { message: Popover.Message },
  GotNewTaskMessage: { message: NewTask.Message },
  SucceededFetchUsers: { users: Schema.Array(User) },
  FailedFetchUsers: { error: ApiError },
  PressedKeyboardControlsShortcut: {},
  PressedNewTaskShortcut: {},
  SucceededMoveTask: { task: Task },
  FailedMoveTask: {
    taskId: Schema.String,
    fromColumnId: Schema.String,
    fromIndex: Schema.Number,
    error: ApiError,
  },
})
export type Message = typeof Message.Type
