import { Option, Schema } from 'effect'
import { Dom, Subscription } from 'foldkit'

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

/**
 * `?` shows or hides the keyboard controls. It is off while a Task is being
 * moved, so a stray key press cannot pull focus away from the moving Task.
 * Layouts differ on whether `?` needs Shift, so both presses are bound.
 */
export const shortcutSubscriptions = Subscription.make<Model, Message>()(
  entry => ({
    keyboardControlsShortcut: entry(
      { isTaskDragIdle: Schema.Boolean },
      {
        modelToDependencies: model => ({
          isTaskDragIdle: model.taskDrag.dragState._tag === 'Idle',
        }),
        dependenciesToStream: ({ isTaskDragIdle }) =>
          Dom.streamFromKeyBindings<Message>({
            bindings: [
              {
                keys: '?',
                isEnabled: isTaskDragIdle,
                mapEvent: () => Message.PressedKeyboardControlsShortcut(),
              },
              {
                keys: 'Shift+?',
                isEnabled: isTaskDragIdle,
                mapEvent: () => Message.PressedKeyboardControlsShortcut(),
              },
            ],
          }),
      },
    ),
  }),
)
