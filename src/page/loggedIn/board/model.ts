import { Option, Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Popover } from '@foldkit/ui'

import { User } from '../../../api/generated'
import * as RemoteData from '../../../ui/remoteData'
import * as BoardDetail from '../boardDetail'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

// MODEL

/**
 * A Move the API did not save. `Rejected`: the Task is back where it was.
 * `BoardChanged`: the Task it was dropped next to had left the Column (someone
 * else changed it), so the Board is loaded again to show its current order.
 */
export const FailedMove = defineTaggedUnion({
  Rejected: { taskTitle: Schema.String, columnName: Schema.String },
  BoardChanged: { taskTitle: Schema.String },
})
export type FailedMove = typeof FailedMove.Type

/** Every User, to name the Assignees of the Board's Tasks. */
export const Users = RemoteData.Remote(Schema.Array(User))

export const Model = Schema.Struct({
  boardDetail: BoardDetail.Model,
  users: Users,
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
    users: RemoteData.idle(),
    taskDrag: TaskDrag.init(),
    maybeFailedMove: Option.none(),
    keyboardControls: Popover.init({ id: 'board-keyboard-controls' }),
    newTask: NewTask.init(),
  })
