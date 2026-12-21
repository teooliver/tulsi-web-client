import { Array, Effect, Option, Order, Schema, pipe } from 'effect'

import { type AuthorizedApi } from '../../../api/client'
import { Board, Column } from '../../../api/generated'

/** A Board with its Columns, in Position order. */
export const BoardWithColumns = Schema.Struct({
  board: Board,
  columns: Schema.Array(Column),
})
export type BoardWithColumns = typeof BoardWithColumns.Type

/** Stays under the browser's limit of parallel requests to one host. */
const BOARD_COLUMNS_CONCURRENCY = 4

/**
 * Every Board with its Columns. The API only lists Columns per Board, so this
 * lists every Board's.
 */
export const fetchBoardsWithColumns = (api: AuthorizedApi) =>
  api.listBoards(undefined).pipe(
    Effect.flatMap(boards =>
      Effect.forEach(
        boards,
        board =>
          api.listBoardColumns(board.id, undefined).pipe(
            Effect.map(columns =>
              BoardWithColumns.make({
                board,
                columns: Array.sortWith(
                  columns,
                  column => column.position,
                  Order.Number,
                ),
              }),
            ),
          ),
        { concurrency: BOARD_COLUMNS_CONCURRENCY },
      ),
    ),
  )

/** The Board a Column is on. */
export const findBoardOfColumn = (
  boardsWithColumns: ReadonlyArray<BoardWithColumns>,
  columnId: string,
): Option.Option<Board> =>
  pipe(
    Array.findFirst(boardsWithColumns, ({ columns }) =>
      Array.some(columns, column => column.id === columnId),
    ),
    Option.map(({ board }) => board),
  )
