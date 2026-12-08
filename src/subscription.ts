import { Effect, Match, Option, Schema, Stream } from 'effect'
import { Subscription } from 'foldkit'

import { Api } from './api/client'
import { Message } from './message'
import { Model, SignedIn } from './model'

const signedInSubscriptions = Subscription.lift(SignedIn.subscriptions)<
  Model,
  Message
>({
  read: model =>
    Match.value(model).pipe(
      Match.tagsExhaustive({
        SignedOut: () => Option.none(),
        SignedIn: signedInModel => Option.some(signedInModel),
      }),
    ),
  toParentMessage: message => Message.GotSignedInMessage({ message }),
})

/**
 * While a User is signed in, every access token the API rejects is reported.
 * update decides whether it is the current Session's token.
 */
const sessionExpirySubscriptions = Subscription.make<Model, Message, Api>()(
  entry => ({
    sessionExpiry: entry(
      { isSignedIn: Schema.Boolean },
      {
        modelToDependencies: model => ({
          isSignedIn: model._tag === 'SignedIn',
        }),
        dependenciesToStream: ({ isSignedIn }) =>
          isSignedIn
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
  signedInSubscriptions,
  sessionExpirySubscriptions,
)
