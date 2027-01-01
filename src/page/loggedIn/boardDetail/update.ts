import { Option, Result } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../api/client'
import { type Board } from '../../../api/generated'
import { type BoardColumn, withChangedColumns } from '../../../domain/board'
import * as RemoteData from '../../../ui/remoteData'
import { FetchBoard, WaitBeforeBoardLoadingNotice } from './command'
import { Message } from './message'
import { type LoadedBoard, type Model } from './model'

type UpdateReturn = Update.Return<Model, Message, Api>

/**
 * Starts loading a Board with its Columns and their Tasks. The same Board
 * stays shown while it refreshes; another Board is dropped. A response for an
 * earlier Board is ignored.
 */
export const load = (model: Model, boardId: string): UpdateReturn => {
  const nextModel = RemoteData.load(model, boardId)
  return {
    model: nextModel,
    commands: [
      FetchBoard({ boardId }),
      ...RemoteData.loadingNoticeWait(model, nextModel, () =>
        WaitBeforeBoardLoadingNotice({ boardId }),
      ),
    ],
  }
}

/** Loads a Board again after its fetch failed. Does nothing otherwise. */
export const retry = (model: Model): UpdateReturn =>
  Option.match(RemoteData.failedKey(model), {
    onNone: () => ({ model }),
    onSome: boardId => load(model, boardId),
  })

/** The loaded Board, if there is one. */
export const loadedBoard = (model: Model): Option.Option<LoadedBoard> =>
  RemoteData.getData(model)

/** Shows a Board's saved values, if that Board is the loaded one. */
export const showSavedBoard = (model: Model, savedBoard: Board): Model =>
  RemoteData.mapData(model, loaded =>
    loaded.board.id === savedBoard.id
      ? modifyFields(loaded, { board: () => savedBoard })
      : loaded,
  )

/**
 * Changes the loaded Board's Columns, and its Default Column when that one is
 * gone. Does nothing until it is loaded.
 */
export const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  RemoteData.mapData(model, loaded => {
    const nextBoardColumns = toNextBoardColumns(loaded.boardColumns)
    return modifyFields(loaded, {
      board: board =>
        withChangedColumns(board, loaded.boardColumns, nextBoardColumns),
      boardColumns: () => nextBoardColumns,
    })
  })

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match<UpdateReturn>(message, {
    SucceededFetchBoard: ({ board, boardColumns }) => ({
      model: RemoteData.settleFor(
        model,
        board.id,
        Result.succeed({ board, boardColumns }),
      ),
    }),

    FailedFetchBoard: ({ boardId, error }) => ({
      model: RemoteData.settleFor(model, boardId, Result.fail(error)),
    }),

    CompletedWaitBeforeBoardLoadingNotice: ({ boardId }) => ({
      model: RemoteData.showLoadingNoticeFor(model, boardId),
    }),
  })
