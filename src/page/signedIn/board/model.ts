import { Option, Schema } from 'effect'

import { Popover } from '@foldkit/ui'

import { Board } from '../../../api/generated'
import { BoardColumn } from '../../../domain/board'
import { ForKey, idle } from '../../../ui/remoteData'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

// MODEL

/** A Board with its Columns and the Tasks in each Column. */
export const LoadedBoard = Schema.Struct({
  board: Board,
  boardColumns: Schema.Array(BoardColumn),
})
export type LoadedBoard = typeof LoadedBoard.Type

/** The Board being shown, loaded by its id. */
export const BoardDetail = ForKey(LoadedBoard)
export type BoardDetail = ForKey<LoadedBoard>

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
    boardDetail: idle(),
    taskDrag: TaskDrag.init(),
    maybeFailedMove: Option.none(),
    keyboardControls: Popover.init({ id: 'board-keyboard-controls' }),
    newTask: NewTask.init(),
  })
