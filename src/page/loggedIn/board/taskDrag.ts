/**
 * Dragging Tasks between the Columns of a Board.
 *
 * This is the only module that knows about drag and drop. It wraps
 * `DragAndDrop` from `@foldkit/ui` (pointer, keyboard and screen reader
 * mechanics) and reports a finished drag as one fact, `DroppedTask`. The Board
 * decides what a drop means; this module only says where a Task was dropped.
 * `keyboardControls` lists the keys a person can use. Space picks a Task up;
 * Enter and a click open it, through a Message the Board supplies. A mouse
 * drags a Task from anywhere on it, a finger only from its drag handle, so that
 * swiping on the rest of the Task scrolls (see
 * `docs/adr/0006-drag-tasks-by-a-handle-on-touch-screens.md`).
 */
import {
  Array,
  Effect,
  Equivalence,
  Match,
  Number,
  Option,
  Record,
  Schema,
  Stream,
  pipe,
} from 'effect'
import { Subscription, Update } from 'foldkit'
import { type Attribute, Html, HtmlBuilder } from 'foldkit/html'
import { defineMessageUnion } from 'foldkit/message'
import { defineTaggedUnion } from 'foldkit/schema'

import { DragAndDrop } from '@foldkit/ui'

import { Task } from '../../../api/generated'
import { type BoardColumn, findTaskPlacement } from '../../../domain/board'
import { type BoardLayout } from '../../../domain/boardLayout'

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
 * Left and Right carry a Task to the neighbouring Column instead of moving it
 * within its Column, whether the Columns sit side by side or above each other.
 * Every other Message goes to DragAndDrop unchanged.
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

/**
 * Puts a Task back when the browser interrupts a pointer drag, for example to
 * scroll. No `pointerup` follows a `pointercancel`, and DragAndDrop only
 * listens for the first, so the drag would otherwise never end.
 */
const interruptedDragSubscriptions = Subscription.make<Model, Message>()(
  entry => ({
    documentPointerCancel: entry(
      { isPointerDown: Schema.Boolean },
      {
        modelToDependencies: ({ dragState }) => ({
          isPointerDown:
            dragState._tag === 'Pending' || dragState._tag === 'Dragging',
        }),
        dependenciesToStream: ({ isPointerDown }) =>
          isPointerDown
            ? Stream.fromEventListener(document, 'pointercancel').pipe(
                Stream.map(() => Message.CancelledDrag()),
              )
            : Stream.empty,
      },
    ),
  }),
)

const COLUMNS = 'task-drag-columns'

const SCROLL_EDGE_PIXELS = 48
const MAX_SCROLL_PIXELS_PER_MS = 0.8
const MIN_MOVE_TO_SCROLL_PIXELS = 8
const MAX_FRAME_MS = 32

type SidewaysDrag = Readonly<{
  startX: number
  clientX: number
  left: number
  right: number
}>

/**
 * How fast the Columns scroll sideways, in pixels per millisecond: faster
 * nearer an edge, negative to the left. A drag only scrolls towards an edge it
 * has moved towards, because a drag handle can already be next to one.
 */
export const sidewaysScrollSpeed = ({
  startX,
  clientX,
  left,
  right,
}: SidewaysDrag): number => {
  const speedAt = (distanceFromEdge: number): number =>
    MAX_SCROLL_PIXELS_PER_MS *
    Number.clamp(1 - distanceFromEdge / SCROLL_EDGE_PIXELS, {
      minimum: 0,
      maximum: 1,
    })
  if (clientX - startX >= MIN_MOVE_TO_SCROLL_PIXELS) {
    return speedAt(right - clientX)
  }
  return startX - clientX >= MIN_MOVE_TO_SCROLL_PIXELS
    ? -speedAt(clientX - left)
    : 0
}

const scrollColumns = (
  startX: number,
  clientX: number,
  elapsedMs: number,
): void => {
  const columns = document.querySelector(`[data-${COLUMNS}]`)
  if (columns === null) {
    return
  }
  const { left, right } = columns.getBoundingClientRect()
  const speed = sidewaysScrollSpeed({
    startX,
    clientX,
    left: Math.max(left, 0),
    right: Math.min(right, window.innerWidth),
  })
  if (speed !== 0) {
    columns.scrollLeft += speed * Math.min(elapsedMs, MAX_FRAME_MS)
  }
}

const isSamePointerDrag = Equivalence.Struct({
  isDragging: Equivalence.Boolean,
})

const PointerDrag = {
  isDragging: Schema.Boolean,
  clientX: Schema.Number,
  clientY: Schema.Number,
}

const pointerDragFromModel = ({ dragState }: Model) =>
  dragState._tag === 'Dragging'
    ? { isDragging: true, ...dragState.current }
    : { isDragging: false, clientX: 0, clientY: 0 }

/**
 * Lets a pointer drag reach the Columns that are off screen. DragAndDrop only
 * scrolls the page up and down.
 */
const scrollSubscriptions = Subscription.make<Model, Message>()(entry => ({
  sidewaysScroll: entry(PointerDrag, {
    modelToDependencies: pointerDragFromModel,
    keepAliveEquivalence: isSamePointerDrag,
    dependenciesToStream: ({ isDragging, clientX: startX }, readPointerDrag) =>
      isDragging
        ? Stream.callback<Message>(() =>
            Effect.acquireRelease(
              Effect.sync(() => {
                const frame = { id: 0, time: performance.now() }
                const step = (time: number): void => {
                  scrollColumns(
                    startX,
                    readPointerDrag().clientX,
                    Math.max(time - frame.time, 0),
                  )
                  frame.time = time
                  frame.id = requestAnimationFrame(step)
                }
                frame.id = requestAnimationFrame(step)
                return frame
              }),
              frame => Effect.sync(() => cancelAnimationFrame(frame.id)),
            ).pipe(Effect.andThen(Effect.never)),
          )
        : Stream.empty,
  }),
  // DragAndDrop works out where a Task would land only when the pointer moves.
  // Scrolling moves the Columns under a pointer that is held still, so this
  // repeats its last position.
  dropTargetAfterScroll: entry(PointerDrag, {
    modelToDependencies: pointerDragFromModel,
    keepAliveEquivalence: isSamePointerDrag,
    dependenciesToStream: ({ isDragging }, readPointerDrag) =>
      isDragging
        ? Stream.fromEventListener(document, 'scroll', { capture: true }).pipe(
            Stream.tap(() =>
              Effect.sync(() => {
                const { clientX, clientY } = readPointerDrag()
                document.dispatchEvent(
                  new PointerEvent('pointermove', { clientX, clientY }),
                )
              }),
            ),
            Stream.drain,
          )
        : Stream.empty,
  }),
}))

export const subscriptions = Subscription.aggregate(
  DragAndDrop.subscriptions,
  interruptedDragSubscriptions,
  scrollSubscriptions,
)

// VIEW

export type KeyboardControl = Readonly<{
  keys: ReadonlyArray<string>
  action: string
}>

type ColumnMoves = Readonly<{
  previousOrNext: string
  nextOrPrevious: string
}>

/** Where a Task goes when it moves between Columns, as each layout shows it. */
const columnMoves: Readonly<Record<BoardLayout, ColumnMoves>> = {
  Columns: {
    previousOrNext: 'Move it to the previous or next Column',
    nextOrPrevious: 'Move it to the next or previous Column',
  },
  List: {
    previousOrNext: 'Move it to the Column above or below',
    nextOrPrevious: 'Move it to the Column below or above',
  },
}

/** The keys for moving a Task without a pointer, as shown to people. */
export const keyboardControls = (
  layout: BoardLayout,
): ReadonlyArray<KeyboardControl> => [
  { keys: ['Enter'], action: 'Open a Task' },
  { keys: ['Space'], action: 'Pick up a Task' },
  { keys: ['Space', 'Enter'], action: 'Drop it' },
  { keys: ['↑', '↓'], action: 'Move it within its Column' },
  { keys: ['←', '→'], action: columnMoves[layout].previousOrNext },
  {
    keys: ['Tab', 'Shift+Tab'],
    action: columnMoves[layout].nextOrPrevious,
  },
  { keys: ['Esc'], action: 'Cancel and put it back' },
]

/**
 * One entry of a Column's Task list while Tasks can be dragged.
 * `Resting` is a Task in its place. `Carried` is the Task being moved with the
 * keyboard, shown where it would land. `DropPlaceholder` marks where a pointer
 * drag would land. `Vacated` holds the place a pointer drag took the Task from.
 */
export const TaskSlot = defineTaggedUnion({
  Resting: { task: Task, index: Schema.Number },
  Carried: { task: Task, index: Schema.Number },
  DropPlaceholder: {},
  Vacated: { task: Task },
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

/**
 * In a list, Columns are above each other, so closing the gap a dragged Task
 * leaves would shift the Columns below it away from the pointer. The Task's
 * place is held there instead. Side by side, the gap closes.
 */
const holdVacatedPlace = (
  model: Model,
  layout: BoardLayout,
  boardColumn: BoardColumn,
  draggedTaskId: string,
): Option.Option<Readonly<{ task: Task; index: number }>> =>
  layout === 'List' && model.dragState._tag === 'Dragging'
    ? Option.map(
        Array.findFirstWithIndex(
          boardColumn.tasks,
          task => task.id === draggedTaskId,
        ),
        ([task, index]) => ({ task, index }),
      )
    : Option.none()

/** The Task list of one Column, with the dragged Task shown where it would land. */
export const taskSlots = (
  model: Model,
  layout: BoardLayout,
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

      const withVacatedPlace = (
        nextSlots: ReadonlyArray<TaskSlot>,
        toIndex: (vacatedIndex: number) => number,
      ): ReadonlyArray<TaskSlot> =>
        Option.match(
          holdVacatedPlace(model, layout, boardColumn, draggedTaskId),
          {
            onNone: () => nextSlots,
            onSome: ({ task, index }) =>
              insertSlot(nextSlots, toIndex(index), TaskSlot.Vacated({ task })),
          },
        )

      if (!isTargetColumn(model, boardColumn.column.id)) {
        return withVacatedPlace(slots, vacatedIndex => vacatedIndex)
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

      return withVacatedPlace(
        insertSlot(slots, targetIndex, landingSlot),
        vacatedIndex =>
          targetIndex <= vacatedIndex ? vacatedIndex + 1 : vacatedIndex,
      )
    },
  })
}

/** True while a dragged Task would land in this Column. */
export const isDropTarget = (model: Model, columnId: string): boolean =>
  DragAndDrop.isDragging(model) && isTargetColumn(model, columnId)

/** Attributes for the list of Columns, which scrolls sideways during a drag. */
export const columnsAttributes = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
): ReadonlyArray<Attribute<ParentMessage>> => [h.DataAttribute(COLUMNS, '')]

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

const DRAG_HANDLE = 'task-drag-handle'

const isOnDragHandle = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(`[data-${DRAG_HANDLE}]`) !== null

/**
 * Attributes for a Task's drag handle, the only part of it a finger can drag.
 * The press itself reaches the handler in `taskAttributes`. Hidden from screen
 * readers, which use the keyboard controls.
 */
export const dragHandleAttributes = <ParentMessage>(
  toParentMessage: (message: Message) => ParentMessage,
  h: HtmlBuilder<ParentMessage>,
): ReadonlyArray<Attribute<ParentMessage>> => [
  h.DataAttribute(DRAG_HANDLE, ''),
  h.AriaHidden(true),
  h.Style({ 'touch-action': 'none' }),
  // NOTE: Stops a tap on the handle from opening the Task. The press has ended
  // by now, so there is no drag left for this Message to cancel.
  h.OnClick(toParentMessage(Message.CancelledDrag()), { propagation: 'Stop' }),
]

/**
 * Attributes that let a Task be picked up with the pointer or with Space, and
 * opened with a click or Enter. DragAndDrop picks a Task up on Enter too, so
 * its keydown handler only sees the keys this one leaves alone. It also picks
 * a Task up wherever a finger touches it and stops it from scrolling there;
 * here only the drag handle does both.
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

  const touchOnlyOnHandle = (
    attribute: Attribute<ParentMessage>,
  ): Attribute<ParentMessage> => {
    if (attribute._tag === 'OnPointerDown') {
      return h.OnPointerDown((...press) => {
        const [pointerType] = press
        const target = press[8]
        return pointerType === 'touch' && !isOnDragHandle(target)
          ? Option.none()
          : attribute.f(...press)
      })
    }
    return attribute._tag === 'Style'
      ? h.Style(Record.remove(attribute.value, 'touch-action'))
      : attribute
  }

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
      attribute => touchOnlyOnHandle(openOnEnter(attribute)),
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
