import { Option, Result } from 'effect'
import { Command, Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Popover } from '@foldkit/ui'

import { type Api } from '../../../api/client'
import {
  type BoardColumn,
  addTask,
  findBoardColumn,
  findTaskPlacement,
  moveTask,
} from '../../../domain/board'
import { type AccessToken } from '../../../domain/session'
import { overlayFolds } from '../../../ui/overlay'
import * as RemoteData from '../../../ui/remoteData'
import { FetchBoard, MoveTask, NavigateToBoardTask } from './command'
import { Message } from './message'
import { FailedMove, Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

type UpdateReturn = Update.Return<Model, Message, Api>
type LoadReturn = Update.Return<Model, Message, Api>
type DroppedTask = typeof TaskDrag.OutMessage.DroppedTask.Type

// LOAD

/** Starts showing a Board: fetches it with its Columns and their Tasks. */
export const load = (
  model: Model,
  boardId: string,
  token: AccessToken,
): LoadReturn => ({
  model: modifyFields(model, {
    boardDetail: () => RemoteData.load(boardId),
    taskDrag: () => TaskDrag.init(),
    maybeFailedMove: () => Option.none(),
    newTask: () => NewTask.init(),
  }),
  commands: [FetchBoard({ token, boardId })],
})

// MOVE

const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  modifyFields(model, {
    boardDetail: boardDetail =>
      RemoteData.mapData(boardDetail, loadedBoard =>
        modifyFields(loadedBoard, { boardColumns: toNextBoardColumns }),
      ),
  })

/**
 * Moves a dropped Task into the Column it was dropped on and asks the API to
 * record the Move. The Board shows the Move straight away. A drop inside the
 * same Column changes nothing, because the API does not store the order of
 * Tasks within a Column.
 */
const moveDroppedTask = (
  model: Model,
  droppedTask: DroppedTask,
  token: AccessToken,
): LoadReturn => {
  const { taskId, fromColumnId, fromIndex, toColumnId, toIndex } = droppedTask

  if (fromColumnId === toColumnId) {
    return { model }
  }

  return {
    model: modifyFields(
      withBoardColumns(model, boardColumns =>
        moveTask(boardColumns, taskId, toColumnId, toIndex),
      ),
      { maybeFailedMove: () => Option.none() },
    ),
    commands: [
      MoveTask({ token, taskId, fromColumnId, fromIndex, toColumnId }),
    ],
  }
}

const failedMoveOf = (
  boardColumns: ReadonlyArray<BoardColumn>,
  taskId: string,
  columnId: string,
): Option.Option<FailedMove> =>
  Option.map(
    Option.all({
      placement: findTaskPlacement(boardColumns, taskId),
      boardColumn: findBoardColumn(boardColumns, columnId),
    }),
    ({ placement, boardColumn }) =>
      FailedMove.make({
        taskTitle: placement.task.title,
        columnName: boardColumn.column.name,
      }),
  )

/** Puts a Task back where it was before a Move the API rejected. */
const undoMove = (
  model: Model,
  taskId: string,
  fromColumnId: string,
  fromIndex: number,
): Model => {
  const nextModel = withBoardColumns(model, boardColumns =>
    moveTask(boardColumns, taskId, fromColumnId, fromIndex),
  )

  return Option.match(RemoteData.getData(nextModel.boardDetail), {
    onNone: () => nextModel,
    onSome: ({ boardColumns }) =>
      modifyFields(nextModel, {
        maybeFailedMove: () => failedMoveOf(boardColumns, taskId, fromColumnId),
      }),
  })
}

// UPDATE

const foldTaskDrag = (token: AccessToken) =>
  Update.foldChild({
    update: TaskDrag.update,
    read: (model: Model) => Option.some(model.taskDrag),
    write: (model, nextTaskDrag) =>
      modifyFields(model, { taskDrag: () => nextTaskDrag }),
    toParentMessage: message => Message.GotTaskDragMessage({ message }),
    foldOutMessage: TaskDrag.OutMessage.match<Update.Step<Model, Message, Api>>(
      {
        DroppedTask: droppedTask => stepModel =>
          moveDroppedTask(stepModel, droppedTask, token),
      },
    ),
  })

const foldKeyboardControls = overlayFolds(Popover, {
  read: (model: Model) => model.keyboardControls,
  write: (model: Model, nextKeyboardControls: Popover.Model): Model =>
    modifyFields(model, { keyboardControls: () => nextKeyboardControls }),
  toParentMessage: (message: Popover.Message): Message =>
    Message.GotKeyboardControlsMessage({ message }),
})

const foldNewTask = (token: AccessToken) =>
  Update.foldChild({
    update: (newTask: NewTask.Model, message: NewTask.Message) =>
      NewTask.update(newTask, message, token),
    read: (model: Model) => Option.some(model.newTask),
    write: (model, nextNewTask) =>
      modifyFields(model, { newTask: () => nextNewTask }),
    toParentMessage: message => Message.GotNewTaskMessage({ message }),
    foldOutMessage: NewTask.OutMessage.match<Update.Step<Model, Message>>({
      CreatedTask:
        ({ columnId, task }) =>
        stepModel => ({
          model: withBoardColumns(stepModel, boardColumns =>
            addTask(boardColumns, columnId, task),
          ),
        }),
    }),
  })

export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchBoard: () =>
      Option.match(RemoteData.failedKey(model.boardDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: boardId => load(model, boardId, token),
      }),

    ClickedDismissFailedMove: () => ({
      model: modifyFields(model, { maybeFailedMove: () => Option.none() }),
    }),

    SelectedTask: ({ taskId }) =>
      Option.match(RemoteData.getData(model.boardDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: ({ board }) => ({
          model,
          commands: [NavigateToBoardTask({ boardId: board.id, taskId })],
        }),
      }),

    CompletedNavigateToBoardTask: () => ({ model }),

    SucceededFetchBoard: ({ board, boardColumns }) => ({
      model: modifyFields(model, {
        boardDetail: boardDetail =>
          RemoteData.settleFor(
            boardDetail,
            board.id,
            Result.succeed({ board, boardColumns }),
          ),
      }),
    }),

    FailedFetchBoard: ({ boardId, error }) => ({
      model: modifyFields(model, {
        boardDetail: boardDetail =>
          RemoteData.settleFor(boardDetail, boardId, Result.fail(error)),
      }),
    }),

    GotTaskDragMessage: ({ message }) => foldTaskDrag(token)(model, message),

    GotKeyboardControlsMessage: ({ message }) =>
      foldKeyboardControls.fold(model, message),

    GotNewTaskMessage: ({ message }) => foldNewTask(token)(model, message),

    PressedKeyboardControlsShortcut: () =>
      model.keyboardControls.isOpen
        ? foldKeyboardControls.close(model)
        : foldKeyboardControls.open(model),

    SucceededMoveTask: () => ({ model }),

    FailedMoveTask: ({ taskId, fromColumnId, fromIndex }) => ({
      model: undoMove(model, taskId, fromColumnId, fromIndex),
      commands: [
        Command.mapMessage(TaskDrag.focusTask(taskId), message =>
          Message.GotTaskDragMessage({ message }),
        ),
      ],
    }),
  })
