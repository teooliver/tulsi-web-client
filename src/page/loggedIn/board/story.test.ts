import { Array, Option } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { type Task } from '../../../api/generated'
import {
  adaSession,
  buildSidebar,
  inProgress,
  roadmap,
  toDo,
  writeSpec,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import * as BoardDetail from '../boardDetail'
import { FetchBoard } from '../boardDetail/command'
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

/** Drags a Task from its place in To do and drops it at `toIndex`. */
const dragTo = (
  task: Task,
  fromIndex: number,
  toColumnId: string,
  toIndex: number,
) => [
  message(
    taskDragMessage(
      TaskDrag.Message.PressedDraggable({
        itemId: task.id,
        containerId: toDo.column.id,
        index: fromIndex,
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

const dragWriteSpecTo = (toColumnId: string, toIndex: number) =>
  dragTo(writeSpec, 0, toColumnId, toIndex)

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
          maybeBeforeTaskId: Option.none(),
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

  test('dropping a Task lower in its own Column saves it at the bottom', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragWriteSpecTo(toDo.column.id, 1),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Build the sidebar', 'Write the spec'],
          [],
        ])
      }),
      Command.expectExact(
        MoveTask({
          token: adaSession.token,
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: toDo.column.id,
          maybeBeforeTaskId: Option.none(),
        }),
      ),
      Command.resolve(MoveTask, Message.SucceededMoveTask({ task: writeSpec })),
    )
  })

  test('dropping a Task higher in its own Column names the Task below it', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragTo(buildSidebar, 1, toDo.column.id, 0),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Build the sidebar', 'Write the spec'],
          [],
        ])
      }),
      Command.expectExact(
        MoveTask({
          token: adaSession.token,
          taskId: buildSidebar.id,
          fromColumnId: toDo.column.id,
          fromIndex: 1,
          toColumnId: toDo.column.id,
          maybeBeforeTaskId: Option.some(writeSpec.id),
        }),
      ),
      Command.resolve(
        MoveTask,
        Message.SucceededMoveTask({ task: buildSidebar }),
      ),
    )
  })

  test('dropping a Task above a Task in another Column names that Task', () => {
    const withSidebarInProgress = modifyFields(loadedRoadmap, {
      boardDetail: () =>
        RemoteData.loaded(roadmap.id, {
          board: roadmap,
          boardColumns: [
            { ...toDo, tasks: [writeSpec] },
            { ...inProgress, tasks: [buildSidebar] },
          ],
        }),
    })

    story(
      update,
      given(withSidebarInProgress),
      ...dragWriteSpecTo(inProgress.column.id, 0),
      model(model => {
        expect(titlesIn(model)).toEqual([
          [],
          ['Write the spec', 'Build the sidebar'],
        ])
      }),
      Command.expectExact(
        MoveTask({
          token: adaSession.token,
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: inProgress.column.id,
          maybeBeforeTaskId: Option.some(buildSidebar.id),
        }),
      ),
      Command.resolve(MoveTask, Message.SucceededMoveTask({ task: writeSpec })),
    )
  })

  test('dropping a Task back on its own place changes nothing', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragWriteSpecTo(toDo.column.id, 0),
      Command.expectNone(),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Write the spec', 'Build the sidebar'],
          [],
        ])
      }),
    )
  })

  test('a Move refused because the Board changed loads the Board again', () => {
    story(
      update,
      given(loadedRoadmap),
      ...dragTo(buildSidebar, 1, toDo.column.id, 0),
      Command.resolve(
        MoveTask,
        Message.FailedMoveTask({
          taskId: buildSidebar.id,
          fromColumnId: toDo.column.id,
          fromIndex: 1,
          error: ApiError.Conflict(),
        }),
      ),
      Command.expectExact(
        FetchBoard({ token: adaSession.token, boardId: roadmap.id }),
      ),
      model(model => {
        expect(RemoteData.isLoadingFor(model.boardDetail, roadmap.id)).toBe(
          true,
        )
        expect(model.maybeFailedMove).toEqual(
          Option.some(
            FailedMove.BoardChanged({ taskTitle: 'Build the sidebar' }),
          ),
        )
      }),
      // Someone else had moved "Write the spec" to In progress meanwhile.
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [
            { ...toDo, tasks: [buildSidebar] },
            { ...inProgress, tasks: [writeSpec] },
          ],
        }),
      ),
      model(model => {
        expect(titlesIn(model)).toEqual([
          ['Build the sidebar'],
          ['Write the spec'],
        ])
        expect(Option.isSome(model.maybeFailedMove)).toBe(true)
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
            FailedMove.Rejected({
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
