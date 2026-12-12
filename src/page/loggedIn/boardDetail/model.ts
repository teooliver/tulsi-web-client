import { Schema } from 'effect'

import { Board } from '../../../api/generated'
import { BoardColumn } from '../../../domain/board'
import * as RemoteData from '../../../ui/remoteData'

// MODEL

/** A Board with its Columns and the Tasks in each Column. */
export const LoadedBoard = Schema.Struct({
  board: Board,
  boardColumns: Schema.Array(BoardColumn),
})
export type LoadedBoard = typeof LoadedBoard.Type

/** The Board a page shows, loaded by its id. */
export const Model = RemoteData.ForKey(LoadedBoard)
export type Model = RemoteData.ForKey<LoadedBoard>

// INIT

export const init = (): Model => RemoteData.idle()
