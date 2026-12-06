import { Effect } from 'effect'

import { BoardColumn } from '../domain/board'
import { type AccessToken } from '../domain/session'
import { Api, ApiError, toApiError } from './client'
import { type Board } from './generated'

/** Stays under the browser's limit of parallel requests to one host. */
const COLUMN_TASKS_CONCURRENCY = 4

export type BoardWithColumns = Readonly<{
  board: Board
  boardColumns: ReadonlyArray<BoardColumn>
}>

/** Fetches a Board with its Columns and the Tasks in each Column. */
export const fetchBoardWithColumns = (
  token: AccessToken,
  boardId: string,
): Effect.Effect<BoardWithColumns, ApiError, Api> =>
  Effect.gen(function* () {
    const api = yield* Api
    const authorizedApi = api.authorized(token)
    const [board, columns] = yield* Effect.all(
      [
        authorizedApi.getBoard(boardId, undefined),
        authorizedApi.listBoardColumns(boardId, undefined),
      ],
      { concurrency: 'unbounded' },
    )
    const boardColumns = yield* Effect.forEach(
      columns,
      column =>
        authorizedApi
          .listColumnTasks(boardId, column.id, undefined)
          .pipe(Effect.map(tasks => BoardColumn.make({ column, tasks }))),
      { concurrency: COLUMN_TASKS_CONCURRENCY },
    )
    return { board, boardColumns }
  }).pipe(Effect.catch(error => Effect.flatMap(toApiError(error), Effect.fail)))
