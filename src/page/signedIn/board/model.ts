import { Option, Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Board } from '../../../api/generated'
import { BoardColumn } from '../../../domain/board'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

// MODEL

export const BoardDetail = defineTaggedUnion({
  NotAsked: {},
  Loading: { boardId: Schema.String },
  Failed: { boardId: Schema.String, error: ApiError },
  Loaded: { board: Board, boardColumns: Schema.Array(BoardColumn) },
})
export type BoardDetail = typeof BoardDetail.Type

/** A Move the API rejected. The Task is back in the Column it came from. */
export const FailedMove = Schema.Struct({
  taskTitle: Schema.String,
  columnName: Schema.String,
})
export type FailedMove = typeof FailedMove.Type

export const Model = Schema.Struct({
  boardDetail: BoardDetail,
  taskDrag: TaskDrag.Model,
  maybeFailedMove: Schema.Option(FailedMove),
  keyboardControls: Popover.Model,
  newTask: NewTask.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    boardDetail: BoardDetail.NotAsked(),
    taskDrag: TaskDrag.init(),
    maybeFailedMove: Option.none(),
    keyboardControls: Popover.init({ id: 'board-keyboard-controls' }),
    newTask: NewTask.init(),
  })
