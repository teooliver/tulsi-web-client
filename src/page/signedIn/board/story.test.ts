import { Array, Option } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import {
  adaSession,
  inProgress,
  roadmap,
  toDo,
  writeSpec,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { MoveTask } from './command'
import { Message } from './message'
import { FailedMove, type Model, init } from './model'
import * as TaskDrag from './taskDrag'
import { update as boardUpdate } from './update'

const update = (model: Model, message: Message) =>
  boardUpdate(model, message, adaSession.token)

const loadedRoadmap = modifyFields(init(), {
  boardDetail: () =>
    RemoteData.loaded(roadmap.id, {
      board: roadmap,
      boardColumns: [toDo, inProgress],
    }),
})

const taskDragMessage = (message: TaskDrag.Message) =>
  Message.GotTaskDragMessage({ message })

const dragWriteSpecTo = (toColumnId: string, toIndex: number) => [
  message(
    taskDragMessage(
      TaskDrag.Message.PressedDraggable({
        itemId: writeSpec.id,
        containerId: toDo.column.id,
        index: 0,
        screenX: 100,
        screenY: 100,
      }),
    ),
  ),
  message(
    taskDragMessage(
      TaskDrag.Message.MovedPointer({
        screenX: 300,
        screenY: 100,
        clientX: 300,
        clientY: 100,
        maybeDropTarget: Option.some({
          containerId: toColumnId,
          index: toIndex,
        }),
      }),
    ),
  ),
  message(taskDragMessage(TaskDrag.Message.ReleasedPointer())),
]

const titlesIn = (model: Model): ReadonlyArray<ReadonlyArray<string>> =>
  Option.match(RemoteData.getData(model.boardDetail), {
    onNone: () => [],
    onSome: ({ boardColumns }) =>
      Array.map(boardColumns, ({ tasks }) =>
        Array.map(tasks, ({ title }) => title),
      ),
  })

describe('moving a Task', () => {
  test('dropping a Task on another Column moves it and records the Move', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragWriteSpecTo(inProgress.column.id, 0),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Build the sidebar'],
          ['Write the spec'],
        ])
      }),
      Command.expectExact(
        MoveTask({
          token: adaSession.token,
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: inProgress.column.id,
        }),
      ),
      Command.resolve(MoveTask, Message.SucceededMoveTask({ task: writeSpec })),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Build the sidebar'],
          ['Write the spec'],
        ])
      }),
    )
  })

  test('dropping a Task in its own Column changes nothing', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragWriteSpecTo(toDo.column.id, 1),
      Command.expectNone(),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Write the spec', 'Build the sidebar'],
          [],
        ])
      }),
    )
  })

  test('a rejected Move puts the Task back, focuses it and says so', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragWriteSpecTo(inProgress.column.id, 0),
      Command.resolve(
        MoveTask,
        Message.FailedMoveTask({
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          error: ApiError.ServerError(),
        }),
      ),
      Command.expectExact(TaskDrag.focusTask(writeSpec.id)),
      Command.resolve(
        TaskDrag.focusTask(writeSpec.id),
        TaskDrag.Message.CompletedFocusItem(),
      ),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Write the spec', 'Build the sidebar'],
          [],
        ])
        expect(model.maybeFailedMove).toEqual(
          Option.some(
            FailedMove.make({
              taskTitle: 'Write the spec',
              columnName: 'To do',
            }),
          ),
        )
      }),
      message(Message.ClickedDismissFailedMove()),
      model(model => {
        expect(model.maybeFailedMove).toEqual(Option.none())
      }),
    )
  })
})

describe('the keyboard controls shortcut', () => {
  test('shows the keyboard controls, then hides them', () => {
    story(
      update,
      given(loadedRoadmap),
      message(Message.PressedKeyboardControlsShortcut()),
      model(model => {
        expect(model.keyboardControls.isOpen).toBe(true)
      }),
      message(Message.PressedKeyboardControlsShortcut()),
      Command.resolve(
        Popover.FocusButton,
        Popover.Message.CompletedFocusButton(),
      ),
      model(model => {
        expect(model.keyboardControls.isOpen).toBe(false)
      }),
    )
  })
})
