import { Effect } from 'effect'

import { BoardColumn } from '../domain/board'
import { Api, ApiError, authorizedApi, failWithApiError } from './client'
import { type Board } from './generated'

/** Stays under the browser's limit of parallel requests to one host. */
const COLUMN_TASKS_CONCURRENCY = 4

export type BoardWithColumns = Readonly<{
  board: Board
  boardColumns: ReadonlyArray<BoardColumn>
}>

/** Fetches a Board with its Columns and the Tasks in each Column. */
export const fetchBoardWithColumns = (
  boardId: string,
): Effect.Effect<BoardWithColumns, ApiError, Api> =>
  Effect.gen(function* () {
    const api = yield* authorizedApi
    const [board, columns] = yield* Effect.all(
      [
        api.getBoard(boardId, undefined),
        api.listBoardColumns(boardId, undefined),
      ],
      { concurrency: 'unbounded' },
    )
    const boardColumns = yield* Effect.forEach(
      columns,
      column =>
        api
          .listColumnTasks(boardId, column.id, undefined)
          .pipe(Effect.map(tasks => BoardColumn.make({ column, tasks }))),
      { concurrency: COLUMN_TASKS_CONCURRENCY },
    )
    return { board, boardColumns }
  }).pipe(Effect.catch(failWithApiError))
