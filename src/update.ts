import { Match, Option } from 'effect'
import { Update } from 'foldkit'
import { UrlRequest } from 'foldkit/navigation'
import { modifyFields } from 'foldkit/struct'
import { toString as urlToString } from 'foldkit/url'

import { type Api } from './api/client'
import {
  LoadExternal,
  LogError,
  LogOut,
  NavigateInternal,
  RedirectToHome,
  RedirectToLogIn,
} from './command'
import { type Session } from './domain/session'
import { Message } from './message'
import { LoggedIn, LoggedOut, Model, Restoring } from './model'
import { AppRoute, urlToAppRoute } from './route'

export type UpdateReturn = Update.Return<Model, Message, Api>
const withUpdateReturn = Match.withReturnType<UpdateReturn>()

const bootLoggedIn = (route: LoggedIn.Model['route'], session: Session) =>
  Update.foldChildInit(LoggedIn.boot(route, session), {
    toParentModel: (loggedInModel): Model => loggedInModel,
    toParentMessage: message => Message.GotLoggedInMessage({ message }),
  })

/** Shows `route` without a Session, or the Log in page if it needs one. */
const startLoggedOut = (route: AppRoute): UpdateReturn =>
  Match.value(route).pipe(
    withUpdateReturn,
    Match.tag('Home', 'LogIn', 'Register', 'NotFound', route => ({
      model: LoggedOut.init(route),
    })),
    Match.orElse(() => ({
      model: LoggedOut.init(AppRoute.LogIn()),
      commands: [RedirectToLogIn()],
    })),
  )

/** Shows `route` in `session`, or Home if it is only for logged-out Users. */
const startLoggedIn = (route: AppRoute, session: Session): UpdateReturn =>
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
      route => bootLoggedIn(route, session),
    ),
    Match.orElse(() => ({
      model: LoggedIn.init(AppRoute.Home(), session),
      commands: [RedirectToHome()],
    })),
  )

/** The API ended the Session: its refresh cookie is no longer accepted. */
const endSession = (): UpdateReturn => ({
  model: LoggedOut.init(AppRoute.LogIn()),
  commands: [RedirectToLogIn()],
})

/** The User chose to Log out: revoke the refresh cookie as well. */
const logOut = (): UpdateReturn => ({
  model: LoggedOut.init(AppRoute.LogIn()),
  commands: [LogOut(), RedirectToLogIn()],
})

const whileRestoring = (
  model: Model,
  toReturn: (restoring: Restoring) => UpdateReturn,
): UpdateReturn =>
  Match.value(model).pipe(
    withUpdateReturn,
    Match.tag('Restoring', toReturn),
    Match.orElse(() => ({ model })),
  )

const foldLoggedOut = Update.foldChild({
  update: LoggedOut.update,
  read: (model: Model) =>
    Match.value(model).pipe(
      Match.tagsExhaustive({
        Restoring: () => Option.none(),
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
        commands: [RedirectToHome()],
      }),
  }),
})

const foldLoggedIn = Update.foldChild({
  update: LoggedIn.update,
  read: (model: Model) =>
    Match.value(model).pipe(
      Match.tagsExhaustive({
        Restoring: () => Option.none(),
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
          Restoring: restoring => ({
            model: modifyFields(restoring, { route: () => route }),
          }),

          LoggedOut: loggedOutModel =>
            Match.value(route).pipe(
              withUpdateReturn,
              Match.tag('Home', 'LogIn', 'Register', 'NotFound', route => ({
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

    SucceededRestoreSession: ({ session }) =>
      whileRestoring(model, ({ route }) => startLoggedIn(route, session)),

    FailedRestoreSession: ({ error }) =>
      whileRestoring(model, ({ route }) => {
        const loggedOut = startLoggedOut(route)
        return error._tag === 'Unauthorized'
          ? loggedOut
          : {
              model: loggedOut.model,
              commands: [
                ...(loggedOut.commands ?? []),
                LogError({
                  entries: ['Failed to restore the Session:', error],
                }),
              ],
            }
      }),

    FailedLogOut: ({ error }) => ({
      model,
      commands: [LogError({ entries: ['Failed to Log out:', error] })],
    }),

    FailedForgetStoredSession: ({ error }) => ({
      model,
      commands: [
        LogError({ entries: ['Failed to remove the stored Session:', error] }),
      ],
    }),

    GotLoggedOutMessage: ({ message }) => foldLoggedOut(model, message),
    GotLoggedInMessage: ({ message }) => foldLoggedIn(model, message),

    ExpiredSession: () =>
      Match.value(model).pipe(
        withUpdateReturn,
        Match.tag('LoggedIn', endSession),
        Match.orElse(() => ({ model })),
      ),

    CompletedNavigateInternal: () => ({ model }),
    CompletedLoadExternal: () => ({ model }),
    CompletedLogOut: () => ({ model }),
    SucceededForgetStoredSession: () => ({ model }),
    CompletedLogError: () => ({ model }),
  })
