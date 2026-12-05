import { Match, Option } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../api/client'
import { type AccessToken, type Session } from '../../domain/session'
import { type SignedInRoute } from '../../route'
import * as BoardPage from './board'
import { FetchBoards, FetchCurrentUser } from './command'
import { Message, OutMessage } from './message'
import { BoardList, Model, init } from './model'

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

/** Moves to a route and loads the data that route shows. */
export const changeRoute = (
  model: Model,
  route: SignedInRoute,
): RouteReturn => {
  const routedModel = modifyFields(model, { route: () => route })

  return Match.value(route).pipe(
    Match.withReturnType<RouteReturn>(),
    Match.tag('Boards', () => fetchBoards(routedModel)),
    Match.tag('Board', ({ boardId }) =>
      Update.foldChildInit(
        BoardPage.load(
          routedModel.boardPage,
          boardId,
          routedModel.session.token,
        ),
        {
          toParentModel: nextBoardPage =>
            modifyFields(routedModel, { boardPage: () => nextBoardPage }),
          toParentMessage: message => Message.GotBoardPageMessage({ message }),
        },
      ),
    ),
    Match.orElse(() => ({ model: routedModel })),
  )
}

export const boot = (route: SignedInRoute, session: Session): RouteReturn =>
  changeRoute(init(route, session), route)

const foldBoardPage = (token: AccessToken) =>
  Update.foldChild({
    update: (boardPage: BoardPage.Model, message: BoardPage.Message) =>
      BoardPage.update(boardPage, message, token),
    read: (model: Model) => Option.some(model.boardPage),
    write: (model, nextBoardPage) =>
      modifyFields(model, { boardPage: () => nextBoardPage }),
    toParentMessage: message => Message.GotBoardPageMessage({ message }),
    toParentOutMessage: BoardPage.OutMessage.match<OutMessage>({
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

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

    GotBoardPageMessage: ({ message }) =>
      foldBoardPage(model.session.token)(model, message),
  })
