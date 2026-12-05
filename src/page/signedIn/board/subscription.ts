import { Option } from 'effect'
import { Subscription } from 'foldkit'

import { Message } from './message'
import { type Model } from './model'
import * as TaskDrag from './taskDrag'

export const subscriptions = Subscription.lift(TaskDrag.subscriptions)<
  Model,
  Message
>({
  read: model => Option.some(model.taskDrag),
  toParentMessage: message => Message.GotTaskDragMessage({ message }),
})
