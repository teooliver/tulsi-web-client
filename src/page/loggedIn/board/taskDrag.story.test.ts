import { Array, Option } from 'effect'
import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  story,
} from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { DragAndDrop } from '@foldkit/ui'

import { done, inProgress, toDo, writeSpec } from '../../../testing/fixture'
import * as TaskDrag from './taskDrag'

const boardColumns = [toDo, inProgress, done]

const pickUpWriteSpec = message(
  DragAndDrop.Message.PressedDraggable({
    itemId: writeSpec.id,
    containerId: toDo.column.id,
    index: 0,
    screenX: 100,
    screenY: 100,
  }),
)

const pointerOver = (columnId: string, index: number) =>
  DragAndDrop.Message.MovedPointer({
    screenX: 300,
    screenY: 100,
    clientX: 300,
    clientY: 100,
    maybeDropTarget: Option.some({ containerId: columnId, index }),
  })

const draggingOver = (columnId: string, index: number): TaskDrag.Model => {
  const pressed = TaskDrag.update(
    TaskDrag.init(),
    DragAndDrop.Message.PressedDraggable({
      itemId: writeSpec.id,
      containerId: toDo.column.id,
      index: 0,
      screenX: 100,
      screenY: 100,
    }),
  )
  return TaskDrag.update(pressed.model, pointerOver(columnId, index)).model
}

const slotTags = (slots: ReadonlyArray<TaskDrag.TaskSlot>) =>
  Array.map(slots, slot =>
    TaskDrag.TaskSlot.match(slot, {
      Resting: ({ task }) => task.title,
      Carried: ({ task }) => `carried ${task.title}`,
      DropPlaceholder: () => 'placeholder',
      Vacated: ({ task }) => `vacated ${task.title}`,
    }),
  )

describe('dropping a Task', () => {
  test('reports where a Task was dropped', () => {
    story(
      TaskDrag.update,
      given(TaskDrag.init()),
      pickUpWriteSpec,
      message(pointerOver(inProgress.column.id, 0)),
      message(DragAndDrop.Message.ReleasedPointer()),
      expectOutMessage(
        TaskDrag.OutMessage.DroppedTask({
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: inProgress.column.id,
          toIndex: 0,
        }),
      ),
    )
  })

  test('reports nothing when the drag is cancelled', () => {
    story(
      TaskDrag.update,
      given(TaskDrag.init()),
      pickUpWriteSpec,
      message(pointerOver(inProgress.column.id, 0)),
      message(DragAndDrop.Message.CancelledDrag()),
      expectNoOutMessage(),
    )
  })
})

const pickUpWriteSpecWithKeyboard = message(
  DragAndDrop.Message.ActivatedKeyboardDrag({
    itemId: writeSpec.id,
    containerId: toDo.column.id,
    index: 0,
  }),
)

const keyboardMoveOfWriteSpec = (
  direction: typeof DragAndDrop.Message.PressedArrowKey.Type.direction,
) =>
  DragAndDrop.ResolveKeyboardMove({
    itemId: writeSpec.id,
    currentContainerId: toDo.column.id,
    currentIndex: 0,
    direction,
  })

describe('moving a Task with the keyboard', () => {
  test.each([
    ['Right', 'NextContainer'],
    ['Left', 'PreviousContainer'],
    ['NextContainer', 'NextContainer'],
    ['PreviousContainer', 'PreviousContainer'],
    ['Down', 'Down'],
    ['Up', 'Up'],
  ] as const)('%s moves the Task %s', (pressed, resolved) => {
    story(
      TaskDrag.update,
      given(TaskDrag.init()),
      pickUpWriteSpecWithKeyboard,
      message(DragAndDrop.Message.PressedArrowKey({ direction: pressed })),
      Command.expectExact(keyboardMoveOfWriteSpec(resolved)),
      Command.resolve(
        DragAndDrop.ResolveKeyboardMove,
        DragAndDrop.Message.CompletedResolveKeyboardMove({
          targetContainerId: toDo.column.id,
          targetIndex: 0,
        }),
      ),
      Command.resolve(
        DragAndDrop.FocusItem,
        DragAndDrop.Message.CompletedFocusItem(),
      ),
    )
  })
})

describe('taskSlots', () => {
  test('lists the Tasks of a Column when nothing is dragged', () => {
    expect(
      slotTags(
        TaskDrag.taskSlots(TaskDrag.init(), 'Columns', boardColumns, toDo),
      ),
    ).toEqual(['Write the spec', 'Build the sidebar'])
  })

  test('takes the dragged Task out of its Column', () => {
    const taskDrag = draggingOver(inProgress.column.id, 0)

    expect(
      slotTags(TaskDrag.taskSlots(taskDrag, 'Columns', boardColumns, toDo)),
    ).toEqual(['Build the sidebar'])
  })

  test('marks where the dragged Task would land', () => {
    const taskDrag = draggingOver(inProgress.column.id, 0)

    expect(
      slotTags(
        TaskDrag.taskSlots(taskDrag, 'Columns', boardColumns, inProgress),
      ),
    ).toEqual(['placeholder'])
    expect(TaskDrag.isDropTarget(taskDrag, inProgress.column.id)).toBe(true)
    expect(TaskDrag.isDropTarget(taskDrag, done.column.id)).toBe(false)
  })
  test('holds the place of the dragged Task in a list', () => {
    const slotsOver = (columnId: string, index: number) =>
      slotTags(
        TaskDrag.taskSlots(
          draggingOver(columnId, index),
          'List',
          boardColumns,
          toDo,
        ),
      )

    expect(slotsOver(inProgress.column.id, 0)).toEqual([
      'vacated Write the spec',
      'Build the sidebar',
    ])
    expect(slotsOver(toDo.column.id, 0)).toEqual([
      'placeholder',
      'vacated Write the spec',
      'Build the sidebar',
    ])
    expect(slotsOver(toDo.column.id, 1)).toEqual([
      'vacated Write the spec',
      'Build the sidebar',
      'placeholder',
    ])
  })
})
