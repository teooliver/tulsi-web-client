import { Array, Option, Order, Schema, pipe } from 'effect'
import { modifyFields } from 'foldkit/struct'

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

/** Where a Task sits on a Board. */
export type TaskPlacement = Readonly<{
  task: Task
  boardColumn: BoardColumn
  index: number
}>

export const findTaskPlacement = (
  boardColumns: ReadonlyArray<BoardColumn>,
  taskId: string,
): Option.Option<TaskPlacement> =>
  Array.findFirst(boardColumns, boardColumn =>
    pipe(
      Array.findFirstIndex(boardColumn.tasks, task => task.id === taskId),
      Option.flatMap(index =>
        Option.map(Array.get(boardColumn.tasks, index), task => ({
          task,
          boardColumn,
          index,
        })),
      ),
    ),
  )

export const findBoardColumn = (
  boardColumns: ReadonlyArray<BoardColumn>,
  columnId: string,
): Option.Option<BoardColumn> =>
  Array.findFirst(
    boardColumns,
    boardColumn => boardColumn.column.id === columnId,
  )

const insertTask = (
  tasks: ReadonlyArray<Task>,
  index: number,
  task: Task,
): ReadonlyArray<Task> =>
  Option.getOrElse(Array.insertAt(tasks, index, task), () =>
    Array.append(tasks, task),
  )

/**
 * Places a Task in a Column at the given index, taking it out of the Column it
 * was in. Leaves the Board unchanged when the Task or the Column is missing.
 */
export const moveTask = (
  boardColumns: ReadonlyArray<BoardColumn>,
  taskId: string,
  toColumnId: string,
  toIndex: number,
): ReadonlyArray<BoardColumn> => {
  const maybeMovedTask = pipe(
    findTaskPlacement(boardColumns, taskId),
    Option.filter(() =>
      Option.isSome(findBoardColumn(boardColumns, toColumnId)),
    ),
    Option.map(({ task }) => Task.make({ ...task, column_id: toColumnId })),
  )

  return Option.match(maybeMovedTask, {
    onNone: () => boardColumns,
    onSome: movedTask =>
      Array.map(boardColumns, boardColumn => {
        const otherTasks = Array.filter(
          boardColumn.tasks,
          task => task.id !== taskId,
        )

        if (boardColumn.column.id === toColumnId) {
          return modifyFields(boardColumn, {
            tasks: () => insertTask(otherTasks, toIndex, movedTask),
          })
        }
        return modifyFields(boardColumn, { tasks: () => otherTasks })
      }),
  })
}
