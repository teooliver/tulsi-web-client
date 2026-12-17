import { Array, Option, Schema } from 'effect'
import { Dom, Subscription } from 'foldkit'

import * as BoardDetail from '../boardDetail'
import { Message } from './message'
import { type Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

export const subscriptions = Subscription.lift(TaskDrag.subscriptions)<
  Model,
  Message
>({
  read: model => Option.some(model.taskDrag),
  toParentMessage: message => Message.GotTaskDragMessage({ message }),
})

/**
 * The Board's shortcuts are off while a Task is being moved, so a stray key
 * press cannot pull focus away from the moving Task, and while the New Task
 * drawer is open, so they cannot act on the Board behind it.
 */
const areShortcutsEnabled = (model: Model): boolean =>
  model.taskDrag.dragState._tag === 'Idle' && !NewTask.isOpen(model.newTask)

const hasColumns = (model: Model): boolean =>
  Option.exists(
    BoardDetail.loadedBoard(model.boardDetail),
    ({ boardColumns }) => Array.isReadonlyArrayNonEmpty(boardColumns),
  )

/**
 * `?` shows or hides the keyboard controls. Layouts differ on whether `?`
 * needs Shift, so both presses are bound. `n` opens the New Task drawer when
 * the Board has a Column to put the Task in and the keyboard controls are
 * hidden. Neither fires while the User is typing in a field.
 */
export const shortcutSubscriptions = Subscription.make<Model, Message>()(
  entry => ({
    keyboardControlsShortcut: entry(
      { isEnabled: Schema.Boolean },
      {
        modelToDependencies: model => ({
          isEnabled: areShortcutsEnabled(model),
        }),
        dependenciesToStream: ({ isEnabled }) =>
          Dom.streamFromKeyBindings<Message>({
            bindings: [
              {
                keys: '?',
                isEnabled,
                mapEvent: () => Message.PressedKeyboardControlsShortcut(),
              },
              {
                keys: 'Shift+?',
                isEnabled,
                mapEvent: () => Message.PressedKeyboardControlsShortcut(),
              },
            ],
          }),
      },
    ),
    newTaskShortcut: entry(
      { isEnabled: Schema.Boolean },
      {
        modelToDependencies: model => ({
          isEnabled:
            areShortcutsEnabled(model) &&
            !model.keyboardControls.isOpen &&
            hasColumns(model),
        }),
        dependenciesToStream: ({ isEnabled }) =>
          Dom.streamFromKeyBindings<Message>({
            bindings: [
              {
                keys: NewTask.NEW_TASK_SHORTCUT,
                isEnabled,
                preventDefault: true,
                mapEvent: () => Message.PressedNewTaskShortcut(),
              },
            ],
          }),
      },
    ),
  }),
)
