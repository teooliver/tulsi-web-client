import { Array, Match, Option, Order, Schema, pipe } from 'effect'
import { modifyFields } from 'foldkit/struct'

import { type Board, Column, Task } from '../api/generated'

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

/**
 * The Position that places a new Column after every Column on its Board. The
 * API puts a Column without a Position first, so a new Column needs one.
 */
export const nextColumnPosition = (
  boardColumns: ReadonlyArray<BoardColumn>,
): number =>
  Array.match(boardColumns, {
    onEmpty: () => 0,
    onNonEmpty: nonEmptyBoardColumns =>
      Array.max(nonEmptyBoardColumns, byPosition).column.position + 1,
  })

export const ColumnDirection = Schema.Literals(['Left', 'Right'])
export type ColumnDirection = typeof ColumnDirection.Type

/** A Column's Position after the Columns are renumbered. */
export const ColumnPosition = Schema.Struct({
  columnId: Schema.String,
  position: Schema.Number,
})
export type ColumnPosition = typeof ColumnPosition.Type

const renumber = (
  sortedBoardColumns: ReadonlyArray<BoardColumn>,
): ReadonlyArray<BoardColumn> =>
  Array.map(sortedBoardColumns, (boardColumn, position) =>
    modifyFields(boardColumn, {
      column: column => modifyFields(column, { position: () => position }),
    }),
  )

/**
 * Swaps a Column with its neighbour on the given side and numbers every
 * Column's Position from 0, so Columns that shared a Position get their own.
 * None when there is no neighbour on that side.
 */
export const moveColumn = (
  boardColumns: ReadonlyArray<BoardColumn>,
  columnId: string,
  direction: ColumnDirection,
): Option.Option<ReadonlyArray<BoardColumn>> => {
  const sorted = Array.sort(boardColumns, byPosition)
  const offset = direction === 'Left' ? -1 : 1

  return pipe(
    Array.findFirstIndex(sorted, ({ column }) => column.id === columnId),
    Option.flatMap(index =>
      Option.all({
        moved: Array.get(sorted, index),
        neighbour: Array.get(sorted, index + offset),
      }).pipe(
        Option.flatMap(({ moved, neighbour }) =>
          pipe(
            Array.replace(sorted, index, neighbour),
            Option.flatMap(Array.replace(index + offset, moved)),
          ),
        ),
      ),
    ),
    Option.map(renumber),
  )
}

/** The Columns whose Position differs between two versions of a Board. */
export const changedPositions = (
  before: ReadonlyArray<BoardColumn>,
  after: ReadonlyArray<BoardColumn>,
): ReadonlyArray<ColumnPosition> =>
  Array.getSomes(
    Array.map(after, ({ column }) =>
      pipe(
        findBoardColumn(before, column.id),
        Option.filter(previous => previous.column.position !== column.position),
        Option.map(() =>
          ColumnPosition.make({
            columnId: column.id,
            position: column.position,
          }),
        ),
      ),
    ),
  )

/** The Column a Column's Tasks go to by default: its left, else its right. */
export const neighbourColumn = (
  boardColumns: ReadonlyArray<BoardColumn>,
  columnId: string,
): Option.Option<BoardColumn> => {
  const sorted = Array.sort(boardColumns, byPosition)

  return pipe(
    Array.findFirstIndex(sorted, ({ column }) => column.id === columnId),
    Option.flatMap(index =>
      Option.orElse(Array.get(sorted, index - 1), () =>
        Array.get(sorted, index + 1),
      ),
    ),
  )
}

/**
 * A Board's Default Column: the one picked at first for a new Task. None only
 * when the Board has no Columns. The leftmost Column stands in when the stored
 * default isn't on the Board, as in the API: it was just deleted, or someone
 * changed the Board while it was being fetched.
 */
export const defaultColumn = (
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
): Option.Option<BoardColumn> =>
  pipe(
    Option.fromNullishOr(board.default_column_id),
    Option.flatMap(columnId => findBoardColumn(boardColumns, columnId)),
    Option.orElse(() => Array.head(Array.sort(boardColumns, byPosition))),
  )

const storeDefaultColumn = (
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
): Board =>
  modifyFields(board, {
    default_column_id: () =>
      Option.match(defaultColumn(board, boardColumns), {
        onNone: () => null,
        onSome: ({ column }) => column.id,
      }),
  })

/**
 * The Board after its Columns changed, with the Default Column the API gives
 * it: the same one while it is still there, else the leftmost one left. It is
 * stored, so a later change of Positions doesn't change it.
 */
export const withChangedColumns = (
  board: Board,
  before: ReadonlyArray<BoardColumn>,
  after: ReadonlyArray<BoardColumn>,
): Board => storeDefaultColumn(storeDefaultColumn(board, before), after)

/** Moves every Task of one Column to the end of another. */
export const moveColumnTasks = (
  boardColumns: ReadonlyArray<BoardColumn>,
  fromColumnId: string,
  toColumnId: string,
): ReadonlyArray<BoardColumn> =>
  Option.match(findBoardColumn(boardColumns, fromColumnId), {
    onNone: () => boardColumns,
    onSome: ({ tasks: movedTasks }) =>
      Array.map(boardColumns, boardColumn =>
        Match.value(boardColumn.column.id).pipe(
          Match.withReturnType<BoardColumn>(),
          Match.when(fromColumnId, () =>
            modifyFields(boardColumn, { tasks: () => [] }),
          ),
          Match.when(toColumnId, () =>
            modifyFields(boardColumn, {
              tasks: tasks =>
                Array.appendAll(
                  tasks,
                  Array.map(movedTasks, task =>
                    Task.make({ ...task, column_id: toColumnId }),
                  ),
                ),
            }),
          ),
          Match.orElse(() => boardColumn),
        ),
      ),
  })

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

/**
 * The Task directly below a Task in its Column. None when it is at the bottom
 * or not on the Board. A Move names this Task as `before_task_id`, so the API
 * puts the moved Task in the same place.
 */
export const taskBelow = (
  boardColumns: ReadonlyArray<BoardColumn>,
  taskId: string,
): Option.Option<Task> =>
  Option.flatMap(
    findTaskPlacement(boardColumns, taskId),
    ({ boardColumn, index }) => Array.get(boardColumn.tasks, index + 1),
  )

/**
 * Adds a new Task to the bottom of a Column, where the API puts a new Task.
 * A Task already on the Board is left where it is, so the same Task is never
 * shown twice.
 */
export const addTask = (
  boardColumns: ReadonlyArray<BoardColumn>,
  columnId: string,
  task: Task,
): ReadonlyArray<BoardColumn> =>
  Option.isSome(findTaskPlacement(boardColumns, task.id))
    ? boardColumns
    : Array.map(boardColumns, boardColumn =>
        boardColumn.column.id === columnId
          ? modifyFields(boardColumn, {
              tasks: tasks => Array.append(tasks, task),
            })
          : boardColumn,
      )

/** Takes a Task off the Board. */
export const removeTask = (
  boardColumns: ReadonlyArray<BoardColumn>,
  taskId: string,
): ReadonlyArray<BoardColumn> =>
  Array.map(boardColumns, boardColumn =>
    modifyFields(boardColumn, {
      tasks: tasks => Array.filter(tasks, task => task.id !== taskId),
    }),
  )

/**
 * Shows a Task's saved values. A Task still in the same Column keeps its
 * place. One that changed Column goes to the bottom of its new Column, where
 * the API puts it, or leaves the Board when its Column is on another Board.
 */
export const replaceTask = (
  boardColumns: ReadonlyArray<BoardColumn>,
  savedTask: Task,
): ReadonlyArray<BoardColumn> => {
  const isInSameColumn = Option.exists(
    findTaskPlacement(boardColumns, savedTask.id),
    ({ boardColumn }) => boardColumn.column.id === savedTask.column_id,
  )
  if (isInSameColumn) {
    return Array.map(boardColumns, boardColumn =>
      modifyFields(boardColumn, {
        tasks: tasks =>
          Array.map(tasks, task =>
            task.id === savedTask.id ? savedTask : task,
          ),
      }),
    )
  }
  const withoutTask = removeTask(boardColumns, savedTask.id)
  return Option.match(Option.fromNullishOr(savedTask.column_id), {
    onNone: () => withoutTask,
    onSome: columnId => addTask(withoutTask, columnId, savedTask),
  })
}
