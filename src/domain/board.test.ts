import { Array } from 'effect'
import { describe, expect, test } from 'vitest'

import {
  buildSidebar,
  done,
  inProgress,
  toDo,
  writeSpec,
} from '../testing/fixture'
import { type BoardColumn, moveTask } from './board'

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
