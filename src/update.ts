import { Match, Option } from 'effect'
import { Command, Update } from 'foldkit'
import { UrlRequest } from 'foldkit/navigation'
import { modifyFields } from 'foldkit/struct'
import { toString as urlToString } from 'foldkit/url'

import { type Api } from './api/client'
import {
  ClearSession,
  LoadExternal,
  LogError,
  NavigateInternal,
  RedirectToHome,
  RedirectToLogIn,
  SaveSession,
} from './command'
import { type Session, isSameAccessToken } from './domain/session'
import { Message } from './message'
import { LoggedIn, LoggedOut, Model } from './model'
import { AppRoute, urlToAppRoute } from './route'

export type UpdateReturn = Update.Return<Model, Message, Api>
const withUpdateReturn = Match.withReturnType<UpdateReturn>()

const logOut = (): UpdateReturn => ({
  model: LoggedOut.init(AppRoute.LogIn()),
  commands: [ClearSession(), RedirectToLogIn()],
})

const foldLoggedOut = Update.foldChild({
  update: LoggedOut.update,
  read: (model: Model) =>
    Match.value(model).pipe(
      Match.tagsExhaustive({
        LoggedOut: loggedOutModel => Option.some(loggedOutModel),
        LoggedIn: () => Option.none(),
      }),
    ),
  write: (_model, nextLoggedOut) => nextLoggedOut,
  toParentMessage: message => Message.GotLoggedOutMessage({ message }),
  foldOutMessage: LoggedOut.OutMessage.match<Update.Step<Model, Message, Api>>({
    SucceededAuthentication:
      ({ session }) =>
      () => ({
        model: LoggedIn.init(AppRoute.Home(), session),
        commands: [SaveSession({ session }), RedirectToHome()],
      }),
  }),
})

const foldLoggedIn = Update.foldChild({
  update: LoggedIn.update,
  read: (model: Model) =>
    Match.value(model).pipe(
      Match.tagsExhaustive({
        LoggedOut: () => Option.none(),
        LoggedIn: loggedInModel => Option.some(loggedInModel),
      }),
    ),
  write: (_model, nextLoggedIn) => nextLoggedIn,
  toParentMessage: message => Message.GotLoggedInMessage({ message }),
  foldOutMessage: LoggedIn.OutMessage.match<Update.Step<Model, Message, Api>>({
    RequestedLogOut: () => logOut,
  }),
})

export const verifySession = (loggedInModel: LoggedIn.Model) =>
  Command.mapMessages(LoggedIn.verifySession(loggedInModel), message =>
    Message.GotLoggedInMessage({ message }),
  )

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedLink: ({ request }) =>
      UrlRequest.match<UpdateReturn>(request, {
        Internal: ({ url }) => ({
          model,
          commands: [NavigateInternal({ url: urlToString(url) })],
        }),
        External: ({ href }) => ({
          model,
          commands: [LoadExternal({ href })],
        }),
      }),

    ChangedUrl: ({ url }) => {
      const route = urlToAppRoute(url)

      return Match.value(model).pipe(
        withUpdateReturn,
        Match.tagsExhaustive({
          LoggedOut: loggedOutModel =>
            Match.value(route).pipe(
              withUpdateReturn,
              Match.tag('LogIn', 'Register', 'NotFound', route => ({
                model: modifyFields(loggedOutModel, { route: () => route }),
              })),
              Match.orElse(() => ({ model, commands: [RedirectToLogIn()] })),
            ),

          LoggedIn: loggedInModel =>
            Match.value(route).pipe(
              withUpdateReturn,
              Match.tag(
                'Home',
                'Boards',
                'Board',
                'BoardConfig',
                'BoardTask',
                'Task',
                'Projects',
                'NotFound',
                route =>
                  Update.foldChildInit(
                    LoggedIn.changeRoute(loggedInModel, route),
                    {
                      toParentModel: nextLoggedIn => nextLoggedIn,
                      toParentMessage: message =>
                        Message.GotLoggedInMessage({ message }),
                    },
                  ),
              ),
              Match.orElse(() => ({ model, commands: [RedirectToHome()] })),
            ),
        }),
      )
    },

    FailedSaveSession: ({ error }) => ({
      model,
      commands: [LogError({ entries: ['Failed to save the Session:', error] })],
    }),

    FailedClearSession: ({ error }) => ({
      model,
      commands: [
        LogError({ entries: ['Failed to clear the Session:', error] }),
      ],
    }),

    GotLoggedOutMessage: ({ message }) => foldLoggedOut(model, message),
    GotLoggedInMessage: ({ message }) => foldLoggedIn(model, message),

    ExpiredSession: ({ token }) =>
      Match.value(model).pipe(
        withUpdateReturn,
        Match.tag('LoggedIn', ({ session }) =>
          isSameAccessToken(session.token, token) ? logOut() : { model },
        ),
        Match.orElse(() => ({ model })),
      ),

    CompletedNavigateInternal: () => ({ model }),
    CompletedLoadExternal: () => ({ model }),
    SucceededSaveSession: () => ({ model }),
    SucceededClearSession: () => ({ model }),
    CompletedLogError: () => ({ model }),
  })

export const bootLoggedIn = (
  route: LoggedIn.Model['route'],
  session: Session,
) =>
  Update.foldChildInit(LoggedIn.boot(route, session), {
    toParentModel: (loggedInModel): LoggedIn.Model => loggedInModel,
    toParentMessage: message => Message.GotLoggedInMessage({ message }),
  })
