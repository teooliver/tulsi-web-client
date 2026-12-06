/**
 * Dragging Tasks between the Columns of a Board.
 *
 * This is the only module that knows about drag and drop. It wraps
 * `DragAndDrop` from `@foldkit/ui` (pointer, keyboard and screen reader
 * mechanics) and reports a finished drag as one fact, `DroppedTask`. The Board
 * decides what a drop means; this module only says where a Task was dropped.
 * `keyboardControls` lists the keys a person can use. Space picks a Task up;
 * Enter and a click open it, through a Message the Board supplies.
 */
import { Array, Match, Option, Schema, pipe } from 'effect'
import { Update } from 'foldkit'
import { type Attribute, Html, HtmlBuilder } from 'foldkit/html'
import { defineMessageUnion } from 'foldkit/message'
import { defineTaggedUnion } from 'foldkit/schema'

import { DragAndDrop } from '@foldkit/ui'

import { Task } from '../../../api/generated'
import { type BoardColumn, findTaskPlacement } from '../../../domain/board'

// MODEL

export const Model = DragAndDrop.Model
export type Model = DragAndDrop.Model

export const init = (): Model => DragAndDrop.init({ id: 'board-tasks' })

// MESSAGE

export const Message = DragAndDrop.Message
export type Message = DragAndDrop.Message

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  DroppedTask: {
    taskId: Schema.String,
    fromColumnId: Schema.String,
    fromIndex: Schema.Number,
    toColumnId: Schema.String,
    toIndex: Schema.Number,
  },
})
export type OutMessage = typeof OutMessage.Type

// UPDATE

const foldDragAndDropOutMessage = DragAndDrop.OutMessage.match<
  Update.StepWithOutMessage<Model, Message, OutMessage>
>({
  Reordered:
    ({ itemId, fromContainerId, fromIndex, toContainerId, toIndex }) =>
    stepModel => ({
      model: stepModel,
      outMessage: OutMessage.DroppedTask({
        taskId: itemId,
        fromColumnId: fromContainerId,
        fromIndex,
        toColumnId: toContainerId,
        toIndex,
      }),
    }),
  Cancelled: () => stepModel => ({ model: stepModel }),
})

const foldDragAndDrop = Update.foldChild({
  update: DragAndDrop.update,
  read: (model: Model) => Option.some(model),
  write: (_model, nextDragAndDrop) => nextDragAndDrop,
  toParentMessage: (message: Message) => message,
  foldOutMessage: foldDragAndDropOutMessage,
})

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage>

/** Carries the Task being moved with the keyboard to the neighbouring Column. */
const moveToNeighbouringColumn = (
  model: Model,
  direction: 'PreviousContainer' | 'NextContainer',
): UpdateReturn =>
  Match.value(model.dragState).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('KeyboardDragging', keyboardDragging => ({
      model,
      commands: [
        DragAndDrop.ResolveKeyboardMove({
          itemId: keyboardDragging.itemId,
          currentContainerId: keyboardDragging.targetContainerId,
          currentIndex: keyboardDragging.targetIndex,
          direction,
        }),
      ],
    })),
    Match.orElse(() => ({ model })),
  )

/**
 * Columns sit side by side, so Left and Right carry a Task to the neighbouring
 * Column instead of moving it within its Column. Every other Message goes to
 * DragAndDrop unchanged.
 */
export const update = (model: Model, message: Message): UpdateReturn =>
  Match.value(message).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.when({ _tag: 'PressedArrowKey', direction: 'Left' }, () =>
      moveToNeighbouringColumn(model, 'PreviousContainer'),
    ),
    Match.when({ _tag: 'PressedArrowKey', direction: 'Right' }, () =>
      moveToNeighbouringColumn(model, 'NextContainer'),
    ),
    Match.orElse(() => foldDragAndDrop(model, message)),
  )

/**
 * Focuses a Task. Moving a Task's element to another Column, as when a
 * rejected Move puts it back, drops keyboard focus.
 */
export const focusTask = (taskId: string) =>
  DragAndDrop.FocusItem({ itemId: taskId })

// SUBSCRIPTION

export const subscriptions = DragAndDrop.subscriptions

// VIEW

export type KeyboardControl = Readonly<{
  keys: ReadonlyArray<string>
  action: string
}>

/** The keys for moving a Task without a pointer, as shown to people. */
export const keyboardControls: ReadonlyArray<KeyboardControl> = [
  { keys: ['Enter'], action: 'Open a Task' },
  { keys: ['Space'], action: 'Pick up a Task' },
  { keys: ['Space', 'Enter'], action: 'Drop it' },
  { keys: ['↑', '↓'], action: 'Move it within its Column' },
  { keys: ['←', '→'], action: 'Move it to the previous or next Column' },
  {
    keys: ['Tab', 'Shift+Tab'],
    action: 'Move it to the next or previous Column',
  },
  { keys: ['Esc'], action: 'Cancel and put it back' },
]

/**
 * One entry of a Column's Task list while Tasks can be dragged.
 * `Resting` is a Task in its place. `Carried` is the Task being moved with the
 * keyboard, shown where it would land. `DropPlaceholder` marks where a pointer
 * drag would land.
 */
export const TaskSlot = defineTaggedUnion({
  Resting: { task: Task, index: Schema.Number },
  Carried: { task: Task, index: Schema.Number },
  DropPlaceholder: {},
})
export type TaskSlot = typeof TaskSlot.Type

const restingSlots = (tasks: ReadonlyArray<Task>): ReadonlyArray<TaskSlot> =>
  Array.map(tasks, (task, index) => TaskSlot.Resting({ task, index }))

const insertSlot = (
  slots: ReadonlyArray<TaskSlot>,
  index: number,
  slot: TaskSlot,
): ReadonlyArray<TaskSlot> =>
  Option.getOrElse(Array.insertAt(slots, index, slot), () =>
    Array.append(slots, slot),
  )

const isTargetColumn = (model: Model, columnId: string): boolean =>
  Option.exists(
    DragAndDrop.maybeDropTarget(model),
    target => target.containerId === columnId,
  )

/** The Task list of one Column, with the dragged Task shown where it would land. */
export const taskSlots = (
  model: Model,
  boardColumns: ReadonlyArray<BoardColumn>,
  boardColumn: BoardColumn,
): ReadonlyArray<TaskSlot> => {
  const maybeDraggedTaskId = pipe(
    DragAndDrop.maybeDraggedItemId(model),
    Option.filter(() => DragAndDrop.isDragging(model)),
  )

  return Option.match(maybeDraggedTaskId, {
    onNone: () => restingSlots(boardColumn.tasks),
    onSome: draggedTaskId => {
      const slots = restingSlots(
        Array.filter(boardColumn.tasks, task => task.id !== draggedTaskId),
      )

      if (!isTargetColumn(model, boardColumn.column.id)) {
        return slots
      }

      const targetIndex = Option.match(DragAndDrop.maybeDropTarget(model), {
        onNone: () => slots.length,
        onSome: target => Math.min(target.index, slots.length),
      })
      const landingSlot = Option.match(
        pipe(
          findTaskPlacement(boardColumns, draggedTaskId),
          Option.filter(() => model.dragState._tag === 'KeyboardDragging'),
        ),
        {
          onNone: () => TaskSlot.DropPlaceholder(),
          onSome: ({ task }) => TaskSlot.Carried({ task, index: targetIndex }),
        },
      )

      return insertSlot(slots, targetIndex, landingSlot)
    },
  })
}

/** True while a dragged Task would land in this Column. */
export const isDropTarget = (model: Model, columnId: string): boolean =>
  DragAndDrop.isDragging(model) && isTargetColumn(model, columnId)

/** Attributes that make a Column's Task list accept dropped Tasks. */
export const columnAttributes = (
  columnId: string,
  columnName: string,
): ReadonlyArray<Attribute<never>> =>
  DragAndDrop.droppable(columnId, columnName)

type TaskAttributesConfig<ParentMessage> = Readonly<{
  model: Model
  task: Task
  columnId: string
  index: number
  toParentMessage: (message: Message) => ParentMessage
  openMessage: ParentMessage
}>

const OPEN_KEY = 'Enter'

/**
 * Attributes that let a Task be picked up with the pointer or with Space, and
 * opened with a click or Enter. DragAndDrop picks a Task up on Enter too, so
 * its keydown handler only sees the keys this one leaves alone.
 */
export const taskAttributes = <ParentMessage>(
  config: TaskAttributesConfig<ParentMessage>,
  h: HtmlBuilder<ParentMessage>,
): ReadonlyArray<Attribute<ParentMessage>> => {
  const isResting = config.model.dragState._tag === 'Idle'

  const openOnEnter = (
    attribute: Attribute<ParentMessage>,
  ): Attribute<ParentMessage> =>
    attribute._tag === 'OnKeyDownPreventDefault'
      ? h.OnKeyDownPreventDefault((key, modifiers) =>
          isResting && key === OPEN_KEY
            ? Option.some(config.openMessage)
            : attribute.f(key, modifiers),
        )
      : attribute

  return [
    ...Array.map(
      DragAndDrop.draggable(
        {
          model: config.model,
          toParentMessage: config.toParentMessage,
          itemId: config.task.id,
          containerId: config.columnId,
          index: config.index,
        },
        h,
      ),
      openOnEnter,
    ),
    // NOTE: A pointer drag takes the Task's element out of its Column, so the
    // click that ends a drag never reaches this handler. Only a press that
    // stays under the activation threshold opens the Task.
    h.OnClick(config.openMessage),
  ]
}

/**
 * The copy of the dragged Task that follows the pointer. Renders nothing
 * unless a Task is being dragged with the pointer.
 */
export const ghostView = <ParentMessage>(
  model: Model,
  boardColumns: ReadonlyArray<BoardColumn>,
  taskView: (task: Task) => Html,
  h: HtmlBuilder<ParentMessage>,
): Html =>
  pipe(
    DragAndDrop.ghostStyle(model),
    Option.flatMap(ghostStyle =>
      pipe(
        DragAndDrop.maybeDraggedItemId(model),
        Option.flatMap(taskId => findTaskPlacement(boardColumns, taskId)),
        Option.map(({ task }) => ({ ghostStyle, task })),
      ),
    ),
    Option.match({
      onNone: () => h.empty,
      onSome: ({ ghostStyle, task }) =>
        h.div([h.Style(ghostStyle), h.AriaHidden(true)], [taskView(task)]),
    }),
  )
