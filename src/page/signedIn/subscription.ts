import { Option } from 'effect'
import { Subscription } from 'foldkit'

import * as BoardPage from './board'
import { Message } from './message'
import { type Model } from './model'

export const subscriptions = Subscription.lift(BoardPage.subscriptions)<
  Model,
  Message
>({
  read: model => Option.some(model.boardPage),
  toParentMessage: message => Message.GotBoardPageMessage({ message }),
  when: ({ route }) => route._tag === 'Board' || route._tag === 'BoardTask',
})
