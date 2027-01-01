import { Array, Option } from 'effect'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Task } from '../api/generated'
import {
  buildSidebar,
  done,
  inProgress,
  roadmap,
  toDo,
  writeSpec,
} from '../testing/fixture'
import {
  type BoardColumn,
  addTask,
  changedPositions,
  defaultColumn,
  moveColumn,
  moveColumnTasks,
  moveTask,
  neighbourColumn,
  nextColumnPosition,
  removeTask,
  replaceTask,
  taskBelow,
  withChangedColumns,
} from './board'

const boardColumns = [toDo, inProgress, done]

const titlesIn = (
  columns: ReadonlyArray<BoardColumn>,
): ReadonlyArray<ReadonlyArray<string>> =>
  Array.map(columns, ({ tasks }) => Array.map(tasks, ({ title }) => title))

describe('moveTask', () => {
  test('places the Task in the target Column at the given index', () => {
    const moved = moveTask(boardColumns, writeSpec.id, inProgress.column.id, 0)

    expect(titlesIn(moved)).toEqual([
      ['Build the sidebar'],
      ['Write the spec'],
      [],
    ])
  })

  test('records the new Column on the Task', () => {
    const moved = moveTask(boardColumns, writeSpec.id, done.column.id, 0)

    expect(moved[2]?.tasks[0]?.column_id).toBe(done.column.id)
  })

  test('appends the Task when the index is past the end of the Column', () => {
    const withTaskInDone = moveTask(
      boardColumns,
      writeSpec.id,
      done.column.id,
      0,
    )
    const moved = moveTask(withTaskInDone, buildSidebar.id, done.column.id, 99)

    expect(titlesIn(moved)).toEqual([
      [],
      [],
      ['Write the spec', 'Build the sidebar'],
    ])
  })

  test('reorders within the same Column', () => {
    const moved = moveTask(boardColumns, buildSidebar.id, toDo.column.id, 0)

    expect(titlesIn(moved)[0]).toEqual(['Build the sidebar', 'Write the spec'])
  })

  test('leaves the Board unchanged when the Task is not on it', () => {
    expect(moveTask(boardColumns, 'missing', done.column.id, 0)).toBe(
      boardColumns,
    )
  })

  test('leaves the Board unchanged when the Column is not on it', () => {
    expect(moveTask(boardColumns, writeSpec.id, 'missing', 0)).toBe(
      boardColumns,
    )
  })
})

describe('taskBelow', () => {
  const boardColumns = [toDo, inProgress]

  test('is the next Task in the same Column', () => {
    expect(taskBelow(boardColumns, writeSpec.id)).toEqual(
      Option.some(buildSidebar),
    )
  })

  test('is none for the bottom Task or a Task not on the Board', () => {
    expect(taskBelow(boardColumns, buildSidebar.id)).toEqual(Option.none())
    expect(taskBelow(boardColumns, 'not-on-the-board')).toEqual(Option.none())
  })
})

describe('nextColumnPosition', () => {
  test('is the first Position on a Board with no Columns', () => {
    expect(nextColumnPosition([])).toBe(0)
  })

  test('comes after the last Column, whatever order the Columns are in', () => {
    expect(nextColumnPosition([done, toDo, inProgress])).toBe(3)
  })
})

const namesAndPositions = (columns: ReadonlyArray<BoardColumn>) =>
  Array.map(columns, ({ column }) => [column.name, column.position])

describe('moveColumn', () => {
  test('swaps a Column with its neighbour', () => {
    const moved = moveColumn(boardColumns, inProgress.column.id, 'Left')

    expect(Option.map(moved, namesAndPositions)).toEqual(
      Option.some([
        ['In progress', 0],
        ['To do', 1],
        ['Done', 2],
      ]),
    )
  })

  test('gives Columns that shared a Position their own', () => {
    const tied = Array.map(boardColumns, boardColumn =>
      modifyFields(boardColumn, {
        column: column => modifyFields(column, { position: () => 0 }),
      }),
    )
    const moved = moveColumn(tied, toDo.column.id, 'Right')

    expect(Option.map(moved, namesAndPositions)).toEqual(
      Option.some([
        ['In progress', 0],
        ['To do', 1],
        ['Done', 2],
      ]),
    )
  })

  test('cannot move past the first or last Column', () => {
    expect(moveColumn(boardColumns, toDo.column.id, 'Left')).toEqual(
      Option.none(),
    )
    expect(moveColumn(boardColumns, done.column.id, 'Right')).toEqual(
      Option.none(),
    )
  })
})

describe('changedPositions', () => {
  test('lists only the Columns whose Position changed', () => {
    const moved = Option.getOrThrow(
      moveColumn(boardColumns, inProgress.column.id, 'Left'),
    )

    expect(changedPositions(boardColumns, moved)).toEqual([
      { columnId: inProgress.column.id, position: 0 },
      { columnId: toDo.column.id, position: 1 },
    ])
  })
})

describe('neighbourColumn', () => {
  test('is the Column to the left', () => {
    expect(
      Option.map(
        neighbourColumn(boardColumns, done.column.id),
        ({ column }) => column.name,
      ),
    ).toEqual(Option.some('In progress'))
  })

  test('is the Column to the right for the first Column', () => {
    expect(
      Option.map(
        neighbourColumn(boardColumns, toDo.column.id),
        ({ column }) => column.name,
      ),
    ).toEqual(Option.some('In progress'))
  })

  test('is none for the only Column', () => {
    expect(neighbourColumn([toDo], toDo.column.id)).toEqual(Option.none())
  })
})

describe('moveColumnTasks', () => {
  test('moves every Task to the end of the other Column', () => {
    const moved = moveColumnTasks(
      boardColumns,
      toDo.column.id,
      inProgress.column.id,
    )

    expect(titlesIn(moved)).toEqual([
      [],
      ['Write the spec', 'Build the sidebar'],
      [],
    ])
  })
})

describe('addTask', () => {
  const shipIt = Task.make({ ...buildSidebar, id: 'ship-it', title: 'Ship it' })

  test('adds the Task to the end of its Column', () => {
    const added = addTask(boardColumns, toDo.column.id, shipIt)

    expect(titlesIn(added)).toEqual([
      ['Write the spec', 'Build the sidebar', 'Ship it'],
      [],
      [],
    ])
  })

  test('leaves a Task that is already on the Board where it is', () => {
    const added = addTask(boardColumns, inProgress.column.id, writeSpec)

    expect(added).toEqual(boardColumns)
  })
})

describe('replaceTask', () => {
  test('a Task saved in the same Column keeps its place', () => {
    const renamed = Task.make({
      ...writeSpec,
      column_id: toDo.column.id,
      title: 'Write the full spec',
    })
    expect(titlesIn(replaceTask(boardColumns, renamed))).toEqual([
      ['Write the full spec', 'Build the sidebar'],
      [],
      [],
    ])
  })

  test('a Task saved in another Column goes to the bottom of it', () => {
    const withTask = moveTask(boardColumns, buildSidebar.id, done.column.id, 0)
    const moved = Task.make({ ...writeSpec, column_id: done.column.id })
    expect(titlesIn(replaceTask(withTask, moved))).toEqual([
      [],
      [],
      ['Build the sidebar', 'Write the spec'],
    ])
  })

  test('a Task saved in a Column on another Board leaves the Board', () => {
    const elsewhere = Task.make({
      ...writeSpec,
      column_id: '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c99',
    })
    expect(titlesIn(replaceTask(boardColumns, elsewhere))).toEqual([
      ['Build the sidebar'],
      [],
      [],
    ])
  })
})

describe('removeTask', () => {
  test('takes the Task off the Board', () => {
    expect(titlesIn(removeTask(boardColumns, writeSpec.id))).toEqual([
      ['Build the sidebar'],
      [],
      [],
    ])
  })
})

describe('the Default Column', () => {
  const withDefault = (columnId: string | null) =>
    modifyFields(roadmap, { default_column_id: () => columnId })

  test('is the one stored on the Board, wherever it is', () => {
    expect(defaultColumn(withDefault(done.column.id), boardColumns)).toEqual(
      Option.some(done),
    )
  })

  test('is the leftmost Column when the stored one is not on the Board', () => {
    expect(
      defaultColumn(withDefault('deleted-column'), [done, inProgress]),
    ).toEqual(Option.some(inProgress))
    expect(defaultColumn(withDefault(null), [done, inProgress])).toEqual(
      Option.some(inProgress),
    )
  })

  test('is none on a Board without Columns', () => {
    expect(defaultColumn(withDefault(toDo.column.id), [])).toEqual(
      Option.none(),
    )
  })

  test('passes to the leftmost Column left when it is deleted', () => {
    const nextBoard = withChangedColumns(
      withDefault(toDo.column.id),
      boardColumns,
      [done, inProgress],
    )
    expect(nextBoard.default_column_id).toBe(inProgress.column.id)
  })

  test('stays when other Columns are added, moved or deleted', () => {
    const board = withDefault(done.column.id)
    expect(withChangedColumns(board, boardColumns, [done])).toEqual(board)
    expect(withChangedColumns(board, [done], boardColumns)).toEqual(board)
  })
})
