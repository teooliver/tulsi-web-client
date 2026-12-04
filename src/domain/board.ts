import { Order, Schema } from 'effect'

import { Column, Task } from '../api/generated'

/** A Column of a Board together with the Tasks in it. */
export const BoardColumn = Schema.Struct({
  column: Column,
  tasks: Schema.Array(Task),
})
export type BoardColumn = typeof BoardColumn.Type

/** Left-to-right order of a Board's Columns. */
export const byPosition = Order.mapInput(
  Order.Number,
  (boardColumn: BoardColumn) => boardColumn.column.position,
)
