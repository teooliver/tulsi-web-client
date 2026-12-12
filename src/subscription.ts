import { Effect, Match, Option, Schema, Stream } from 'effect'
import { Subscription } from 'foldkit'

import { Api } from './api/client'
import { Message } from './message'
import { LoggedIn, Model } from './model'

const loggedInSubscriptions = Subscription.lift(LoggedIn.subscriptions)<
  Model,
  Message
>({
  read: model =>
    Match.value(model).pipe(
      Match.tagsExhaustive({
        LoggedOut: () => Option.none(),
        LoggedIn: loggedInModel => Option.some(loggedInModel),
      }),
    ),
  toParentMessage: message => Message.GotLoggedInMessage({ message }),
})

/**
 * While a User is logged in, every access token the API rejects is reported.
 * update decides whether it is the current Session's token.
 */
const sessionExpirySubscriptions = Subscription.make<Model, Message, Api>()(
  entry => ({
    sessionExpiry: entry(
      { isLoggedIn: Schema.Boolean },
      {
        modelToDependencies: model => ({
          isLoggedIn: model._tag === 'LoggedIn',
        }),
        dependenciesToStream: ({ isLoggedIn }) =>
          isLoggedIn
            ? Stream.unwrap(
                Effect.map(Api, api =>
                  Stream.map(api.rejectedTokens, token =>
                    Message.ExpiredSession({ token }),
                  ),
                ),
              )
            : Stream.empty,
      },
    ),
  }),
)

export const subscriptions = Subscription.aggregate(
  loggedInSubscriptions,
  sessionExpirySubscriptions,
)
