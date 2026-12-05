import { Match, Option } from 'effect'
import { Subscription } from 'foldkit'

import { Message } from './message'
import { Model, SignedIn } from './model'

export const subscriptions = Subscription.lift(SignedIn.subscriptions)<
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
