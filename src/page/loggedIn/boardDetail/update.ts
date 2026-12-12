import { Option, Result } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../api/client'
import { type BoardColumn } from '../../../domain/board'
import { type AccessToken } from '../../../domain/session'
import * as RemoteData from '../../../ui/remoteData'
import { FetchBoard } from './command'
import { Message } from './message'
import { type LoadedBoard, type Model } from './model'

type UpdateReturn = Update.Return<Model, Message, Api>

/**
 * Starts loading a Board with its Columns and their Tasks, dropping whatever
 * was loaded before. A response for an earlier Board is ignored.
 */
export const load = (boardId: string, token: AccessToken): UpdateReturn => ({
  model: RemoteData.load(boardId),
  commands: [FetchBoard({ token, boardId })],
})

/** Loads a Board again after its fetch failed. Does nothing otherwise. */
export const retry = (model: Model, token: AccessToken): UpdateReturn =>
  Option.match(RemoteData.failedKey(model), {
    onNone: () => ({ model }),
    onSome: boardId => load(boardId, token),
  })

/** The loaded Board, if there is one. */
export const loadedBoard = (model: Model): Option.Option<LoadedBoard> =>
  RemoteData.getData(model)

/** Changes the loaded Board's Columns. Does nothing until it is loaded. */
export const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  RemoteData.mapData(model, loaded =>
    modifyFields(loaded, { boardColumns: toNextBoardColumns }),
  )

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
  })
