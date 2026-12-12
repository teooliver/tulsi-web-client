import { Effect, Match, Option, Schema } from 'effect'
import { KeyValueStore } from 'effect/persistence'
import { Runtime } from 'foldkit'
import { Url } from 'foldkit/url'

import { BrowserKeyValueStore } from '@effect/platform-browser'

import { type Api } from './api/client'
import { RedirectToHome, RedirectToLogIn } from './command'
import { SESSION_STORAGE_KEY } from './constant'
import { Session, StoredSessionJson, makeSession } from './domain/session'
import { Message } from './message'
import { LoggedIn, LoggedOut, Model } from './model'
import { AppRoute, urlToAppRoute } from './route'
import { type UpdateReturn, bootLoggedIn, verifySession } from './update'

// FLAGS

export const Flags = Schema.Struct({ maybeSession: Schema.Option(Session) })
export type Flags = typeof Flags.Type

export const flags: Effect.Effect<Flags> = Effect.gen(function* () {
  const store = yield* KeyValueStore.KeyValueStore
  const json = yield* Effect.fromOption(
    Option.fromNullishOr(yield* store.get(SESSION_STORAGE_KEY)),
  )
  const stored = yield* Schema.decodeEffect(StoredSessionJson)(json)
  return Flags.make({ maybeSession: Option.some(makeSession(stored)) })
}).pipe(
  Effect.catch(() =>
    Effect.succeed(Flags.make({ maybeSession: Option.none() })),
  ),
  Effect.provide(BrowserKeyValueStore.layerLocalStorage),
)

// INIT

const withInitReturn = Match.withReturnType<UpdateReturn>()

export const init: Runtime.RoutingApplicationInit<
  Model,
  Message,
  Flags,
  Api
> = (flags: Flags, url: Url): UpdateReturn => {
  const route = urlToAppRoute(url)

  return Option.match(flags.maybeSession, {
    onNone: () =>
      Match.value(route).pipe(
        withInitReturn,
        Match.tag('LogIn', 'Register', 'NotFound', route => ({
          model: LoggedOut.init(route),
        })),
        Match.orElse(() => ({
          model: LoggedOut.init(AppRoute.LogIn()),
          commands: [RedirectToLogIn()],
        })),
      ),

    onSome: session =>
      Match.value(route).pipe(
        withInitReturn,
        Match.tag(
          'Home',
          'Boards',
          'Board',
          'BoardConfig',
          'BoardTask',
          'Task',
          'Projects',
          'NotFound',
          route => {
            const loggedInBoot = bootLoggedIn(route, session)
            return {
              model: loggedInBoot.model,
              commands: [
                ...verifySession(loggedInBoot.model),
                ...(loggedInBoot.commands ?? []),
              ],
            }
          },
        ),
        Match.orElse(() => {
          const loggedInModel = LoggedIn.init(AppRoute.Home(), session)
          return {
            model: loggedInModel,
            commands: [...verifySession(loggedInModel), RedirectToHome()],
          }
        }),
      ),
  })
}
