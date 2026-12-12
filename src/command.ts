import { Console, Effect, Schema } from 'effect'
import { KeyValueStore } from 'effect/persistence'
import { Command } from 'foldkit'
import { load, pushUrl, replaceUrl } from 'foldkit/navigation'

import { BrowserKeyValueStore } from '@effect/platform-browser'

import { Api, catchApiError } from './api/client'
import { LEGACY_SESSION_STORAGE_KEY } from './constant'
import { makeSession } from './domain/session'
import { Message } from './message'
import { homeRouter, logInRouter } from './route'

// SESSION

export const RestoreSession = Command.define('RestoreSession', {
  messages: [Message.SucceededRestoreSession, Message.FailedRestoreSession],
  execute: Effect.gen(function* () {
    const api = yield* Api
    const user = yield* api.restoreSession
    return Message.SucceededRestoreSession({ session: makeSession(user) })
  }).pipe(catchApiError(error => Message.FailedRestoreSession({ error }))),
})

export const LogOut = Command.define('LogOut', {
  messages: [Message.CompletedLogOut, Message.FailedLogOut],
  execute: Effect.gen(function* () {
    const api = yield* Api
    yield* api.logOut
    return Message.CompletedLogOut()
  }).pipe(catchApiError(error => Message.FailedLogOut({ error }))),
})

/** Removes the Session an earlier version of the client stored, so no access
 * token is left in localStorage. */
export const ForgetStoredSession = Command.define('ForgetStoredSession', {
  messages: [
    Message.SucceededForgetStoredSession,
    Message.FailedForgetStoredSession,
  ],
  execute: Effect.gen(function* () {
    const store = yield* KeyValueStore.KeyValueStore
    yield* store.remove(LEGACY_SESSION_STORAGE_KEY)
    return Message.SucceededForgetStoredSession()
  }).pipe(
    Effect.catch(error =>
      Effect.succeed(
        Message.FailedForgetStoredSession({ error: String(error) }),
      ),
    ),
    Effect.provide(BrowserKeyValueStore.layerLocalStorage),
  ),
})

export const LogError = Command.define('LogError', {
  args: { entries: Schema.Array(Schema.Unknown) },
  messages: [Message.CompletedLogError],
  execute: ({ entries }) =>
    Console.error(...entries).pipe(Effect.as(Message.CompletedLogError())),
})

// NAVIGATION

export const NavigateInternal = Command.define('NavigateInternal', {
  args: { url: Schema.String },
  messages: [Message.CompletedNavigateInternal],
  execute: ({ url }) =>
    pushUrl(url).pipe(Effect.as(Message.CompletedNavigateInternal())),
})

export const LoadExternal = Command.define('LoadExternal', {
  args: { href: Schema.String },
  messages: [Message.CompletedLoadExternal],
  execute: ({ href }) =>
    load(href).pipe(Effect.as(Message.CompletedLoadExternal())),
})

export const RedirectToLogIn = Command.define('RedirectToLogIn', {
  messages: [Message.CompletedNavigateInternal],
  execute: replaceUrl(logInRouter()).pipe(
    Effect.as(Message.CompletedNavigateInternal()),
  ),
})

export const RedirectToHome = Command.define('RedirectToHome', {
  messages: [Message.CompletedNavigateInternal],
  execute: replaceUrl(homeRouter()).pipe(
    Effect.as(Message.CompletedNavigateInternal()),
  ),
})
