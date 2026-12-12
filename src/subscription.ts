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
        Restoring: () => Option.none(),
        LoggedOut: () => Option.none(),
        LoggedIn: loggedInModel => Option.some(loggedInModel),
      }),
    ),
  toParentMessage: message => Message.GotLoggedInMessage({ message }),
})

/** While a User is logged in, reports when the API ends their Session. */
const sessionEndSubscriptions = Subscription.make<Model, Message, Api>()(
  entry => ({
    sessionEnd: entry(
      { isLoggedIn: Schema.Boolean },
      {
        modelToDependencies: model => ({
          isLoggedIn: model._tag === 'LoggedIn',
        }),
        dependenciesToStream: ({ isLoggedIn }) =>
          isLoggedIn
            ? Stream.unwrap(
                Effect.map(Api, api =>
                  Stream.map(api.endedSessions, () => Message.ExpiredSession()),
                ),
              )
            : Stream.empty,
      },
    ),
  }),
)

export const subscriptions = Subscription.aggregate(
  loggedInSubscriptions,
  sessionEndSubscriptions,
)
