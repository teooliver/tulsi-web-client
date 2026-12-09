import { Option, Schema } from 'effect'

import { Popover } from '@foldkit/ui'

import * as BoardDetail from '../boardDetail'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

// MODEL

/** A Move the API rejected. The Task is back in the Column it came from. */
export const FailedMove = Schema.Struct({
  taskTitle: Schema.String,
  columnName: Schema.String,
})
export type FailedMove = typeof FailedMove.Type

export const Model = Schema.Struct({
  boardDetail: BoardDetail.Model,
  taskDrag: TaskDrag.Model,
  maybeFailedMove: Schema.Option(FailedMove),
  keyboardControls: Popover.Model,
  newTask: NewTask.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    boardDetail: BoardDetail.init(),
    taskDrag: TaskDrag.init(),
    maybeFailedMove: Option.none(),
    keyboardControls: Popover.init({ id: 'board-keyboard-controls' }),
    newTask: NewTask.init(),
  })
