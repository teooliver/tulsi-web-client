import { Match } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../api/client'
import { type Session } from '../../domain/session'
import { type SignedInRoute } from '../../route'
import { FetchBoard, FetchBoards, FetchCurrentUser } from './command'
import { Message, OutMessage } from './message'
import { BoardDetail, BoardList, Model, init } from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
type RouteReturn = Update.Return<Model, Message, Api>

/** Confirms a restored Session is still accepted by the API. */
export const verifySession = (model: Model) => [
  FetchCurrentUser({ token: model.session.token }),
]

const fetchBoards = (model: Model): RouteReturn => ({
  model: modifyFields(model, { boardList: () => BoardList.Loading() }),
  commands: [FetchBoards({ token: model.session.token })],
})

const fetchBoard = (model: Model, boardId: string): RouteReturn => ({
  model: modifyFields(model, { boardDetail: () => BoardDetail.Loading() }),
  commands: [FetchBoard({ token: model.session.token, boardId })],
})

/** A Board response only applies while its Board is still the one open. */
const isShowingBoard = (model: Model, boardId: string): boolean =>
  model.route._tag === 'Board' && model.route.boardId === boardId

/** Moves to a route and loads the data that route shows. */
export const changeRoute = (
  model: Model,
  route: SignedInRoute,
): RouteReturn => {
  const routedModel = modifyFields(model, { route: () => route })

  return Match.value(route).pipe(
    Match.withReturnType<RouteReturn>(),
    Match.tag('Boards', () => fetchBoards(routedModel)),
    Match.tag('Board', ({ boardId }) => fetchBoard(routedModel, boardId)),
    Match.orElse(() => ({ model: routedModel })),
  )
}

export const boot = (route: SignedInRoute, session: Session): RouteReturn =>
  changeRoute(init(route, session), route)

/** A 401 from any authorized request ends the Session. */
const handleApiError = (
  model: Model,
  error: ApiError,
  onOtherError: () => UpdateReturn,
): UpdateReturn =>
  Match.value(error).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Unauthorized', () => ({
      model,
      outMessage: OutMessage.ExpiredSession(),
    })),
    Match.orElse(onOtherError),
  )

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedSignOut: () => ({
      model,
      outMessage: OutMessage.RequestedSignOut(),
    }),

    ClickedRetryFetchBoards: () => fetchBoards(model),

    ClickedRetryFetchBoard: ({ boardId }) => fetchBoard(model, boardId),

    SucceededFetchCurrentUser: ({ user }) => ({
      model: modifyFields(model, {
        session: session => modifyFields(session, { user: () => user }),
      }),
    }),

    FailedFetchCurrentUser: ({ error }) =>
      handleApiError(model, error, () => ({ model })),

    SucceededFetchBoards: ({ boards }) => ({
      model: modifyFields(model, {
        boardList: () => BoardList.Loaded({ boards }),
      }),
    }),

    FailedFetchBoards: ({ error }) =>
      handleApiError(model, error, () => ({
        model: modifyFields(model, {
          boardList: () => BoardList.Failed({ error }),
        }),
      })),

    SucceededFetchBoard: ({ board, boardColumns }) =>
      isShowingBoard(model, board.id)
        ? {
            model: modifyFields(model, {
              boardDetail: () => BoardDetail.Loaded({ board, boardColumns }),
            }),
          }
        : { model },

    FailedFetchBoard: ({ boardId, error }) =>
      handleApiError(model, error, () =>
        isShowingBoard(model, boardId)
          ? {
              model: modifyFields(model, {
                boardDetail: () => BoardDetail.Failed({ error }),
              }),
            }
          : { model },
      ),
  })
