import { Array, Option, Result, pipe } from 'effect'
import { Command, Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Popover } from '@foldkit/ui'

import { type Api, type ApiError } from '../../../api/client'
import { type Task } from '../../../api/generated'
import {
  type BoardColumn,
  addTask,
  byPosition,
  findBoardColumn,
  findTaskPlacement,
  moveTask,
  removeTask,
  replaceTask,
  taskBelow,
} from '../../../domain/board'
import { overlayFolds } from '../../../ui/overlay'
import * as RemoteData from '../../../ui/remoteData'
import * as BoardDetail from '../boardDetail'
import { FetchUsers, MoveTask, NavigateToBoardTask } from './command'
import { Message } from './message'
import { FailedMove, Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

type UpdateReturn = Update.Return<Model, Message, Api>
type LoadReturn = Update.Return<Model, Message, Api>
type DroppedTask = typeof TaskDrag.OutMessage.DroppedTask.Type

// LOAD

/** Fetches the Users. Those already loaded stay meanwhile. */
const loadUsers = (model: Model): LoadReturn => ({
  model: modifyFields(model, { users: RemoteData.reload }),
  commands: [FetchUsers()],
})

const loadBoardDetail = (model: Model, boardId: string): LoadReturn =>
  Update.foldChildInit(BoardDetail.load(model.boardDetail, boardId), {
    toParentModel: boardDetail =>
      modifyFields(model, {
        boardDetail: () => boardDetail,
        taskDrag: () => TaskDrag.init(),
        maybeFailedMove: () => Option.none(),
      }),
    toParentMessage: message => Message.GotBoardDetailMessage({ message }),
  })

/**
 * Starts showing a Board: fetches it with its Columns and their Tasks, and the
 * Users, to name the Tasks' Assignees.
 */
export const load = (model: Model, boardId: string): LoadReturn =>
  Update.combine(model, [
    stepModel => loadBoardDetail(stepModel, boardId),
    loadUsers,
  ])

// MOVE

const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  modifyFields(model, {
    boardDetail: boardDetail =>
      BoardDetail.withBoardColumns(boardDetail, toNextBoardColumns),
  })

/**
 * Shows a Task's saved values, moving it to the bottom of its new Column if
 * its Column changed.
 */
export const showSavedTask = (model: Model, savedTask: Task): Model =>
  withBoardColumns(model, boardColumns => replaceTask(boardColumns, savedTask))

/** Takes a deleted Task off the Board. */
export const hideDeletedTask = (model: Model, taskId: string): Model =>
  withBoardColumns(model, boardColumns => removeTask(boardColumns, taskId))

/**
 * Puts a dropped Task where it was dropped and asks the API to save it there,
 * naming the Task that ends up directly below it. The Board shows the new
 * place straight away. A drop back on the Task's own place changes nothing.
 */
const moveDroppedTask = (
  model: Model,
  droppedTask: DroppedTask,
): LoadReturn => {
  const { taskId, fromColumnId, fromIndex, toColumnId, toIndex } = droppedTask

  if (fromColumnId === toColumnId && fromIndex === toIndex) {
    return { model }
  }

  const nextModel = modifyFields(
    withBoardColumns(model, boardColumns =>
      moveTask(boardColumns, taskId, toColumnId, toIndex),
    ),
    { maybeFailedMove: () => Option.none() },
  )
  const maybeBeforeTaskId = pipe(
    BoardDetail.loadedBoard(nextModel.boardDetail),
    Option.flatMap(({ boardColumns }) => taskBelow(boardColumns, taskId)),
    Option.map(({ id }) => id),
  )

  return {
    model: nextModel,
    commands: [
      MoveTask({
        taskId,
        fromColumnId,
        fromIndex,
        toColumnId,
        maybeBeforeTaskId,
      }),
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
      FailedMove.Rejected({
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

  return Option.match(BoardDetail.loadedBoard(nextModel.boardDetail), {
    onNone: () => nextModel,
    onSome: ({ boardColumns }) =>
      modifyFields(nextModel, {
        maybeFailedMove: () => failedMoveOf(boardColumns, taskId, fromColumnId),
      }),
  })
}

/**
 * Loads the Board again after the API refused a Move because the Task it was
 * dropped next to is no longer in that Column: someone else changed the
 * Column, so the Board on screen is out of date.
 */
const reloadChangedBoard = (model: Model, taskId: string): LoadReturn =>
  Option.match(BoardDetail.loadedBoard(model.boardDetail), {
    onNone: (): LoadReturn => ({ model }),
    onSome: ({ board, boardColumns }) => {
      const boardLoad = load(model, board.id)
      return {
        ...boardLoad,
        model: modifyFields(boardLoad.model, {
          maybeFailedMove: () =>
            Option.map(findTaskPlacement(boardColumns, taskId), ({ task }) =>
              FailedMove.BoardChanged({ taskTitle: task.title }),
            ),
        }),
      }
    },
  })

const isConflict = (error: ApiError): boolean => error._tag === 'Conflict'

// UPDATE

const boardDetailFold = {
  read: (model: Model) => Option.some(model.boardDetail),
  write: (model: Model, nextBoardDetail: BoardDetail.Model): Model =>
    modifyFields(model, { boardDetail: () => nextBoardDetail }),
  toParentMessage: (message: BoardDetail.Message): Message =>
    Message.GotBoardDetailMessage({ message }),
}

const foldBoardDetail = Update.foldChild({
  update: BoardDetail.update,
  ...boardDetailFold,
})

const retryBoardDetail = Update.foldChildStep({
  update: (boardDetail: BoardDetail.Model) => BoardDetail.retry(boardDetail),
  ...boardDetailFold,
})

const foldTaskDrag = Update.foldChild({
  update: TaskDrag.update,
  read: (model: Model) => Option.some(model.taskDrag),
  write: (model, nextTaskDrag) =>
    modifyFields(model, { taskDrag: () => nextTaskDrag }),
  toParentMessage: message => Message.GotTaskDragMessage({ message }),
  foldOutMessage: TaskDrag.OutMessage.match<Update.Step<Model, Message, Api>>({
    DroppedTask: droppedTask => stepModel =>
      moveDroppedTask(stepModel, droppedTask),
  }),
})

const foldKeyboardControls = overlayFolds(Popover, {
  read: (model: Model) => model.keyboardControls,
  write: (model: Model, nextKeyboardControls: Popover.Model): Model =>
    modifyFields(model, { keyboardControls: () => nextKeyboardControls }),
  toParentMessage: (message: Popover.Message): Message =>
    Message.GotKeyboardControlsMessage({ message }),
})

const newTaskFold = {
  read: (model: Model) => Option.some(model.newTask),
  write: (model: Model, nextNewTask: NewTask.Model): Model =>
    modifyFields(model, { newTask: () => nextNewTask }),
  toParentMessage: (message: NewTask.Message): Message =>
    Message.GotNewTaskMessage({ message }),
}

const foldNewTask = Update.foldChild({
  update: (newTask: NewTask.Model, message: NewTask.Message) =>
    NewTask.update(newTask, message),
  ...newTaskFold,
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

/** Opens the New Task drawer, starting on the Board's first Column. */
const openNewTask = (model: Model): UpdateReturn =>
  pipe(
    BoardDetail.loadedBoard(model.boardDetail),
    Option.flatMap(({ boardColumns }) =>
      Array.head(Array.sort(boardColumns, byPosition)),
    ),
    Option.match({
      onNone: (): UpdateReturn => ({ model }),
      onSome: ({ column }) =>
        Update.foldChildStep({
          update: (newTask: NewTask.Model) => NewTask.open(newTask, column.id),
          ...newTaskFold,
        })(model),
    }),
  )

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedDismissFailedMove: () => ({
      model: modifyFields(model, { maybeFailedMove: () => Option.none() }),
    }),

    SelectedTask: ({ reference, layout }) =>
      Option.match(BoardDetail.loadedBoard(model.boardDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: ({ board }) => ({
          model,
          commands: [
            NavigateToBoardTask({ boardId: board.id, reference, layout }),
          ],
        }),
      }),

    CompletedNavigateToBoardTask: () => ({ model }),

    ClickedRetryFetchBoard: () =>
      Update.combine(model, [retryBoardDetail, loadUsers]),

    GotBoardDetailMessage: ({ message }) => foldBoardDetail(model, message),

    GotTaskDragMessage: ({ message }) => foldTaskDrag(model, message),

    GotKeyboardControlsMessage: ({ message }) =>
      foldKeyboardControls.fold(model, message),

    GotNewTaskMessage: ({ message }) => foldNewTask(model, message),

    SucceededFetchUsers: ({ users }) => ({
      model: modifyFields(model, {
        users: remoteUsers =>
          RemoteData.settle(remoteUsers, Result.succeed(users)),
      }),
    }),

    FailedFetchUsers: ({ error }) => ({
      model: modifyFields(model, {
        users: remoteUsers =>
          RemoteData.settle(remoteUsers, Result.fail(error)),
      }),
    }),

    PressedKeyboardControlsShortcut: () =>
      model.keyboardControls.isOpen
        ? foldKeyboardControls.close(model)
        : foldKeyboardControls.open(model),

    PressedNewTaskShortcut: () => openNewTask(model),

    SucceededMoveTask: () => ({ model }),

    FailedMoveTask: ({ taskId, fromColumnId, fromIndex, error }) =>
      isConflict(error)
        ? reloadChangedBoard(model, taskId)
        : {
            model: undoMove(model, taskId, fromColumnId, fromIndex),
            commands: [
              Command.mapMessage(TaskDrag.focusTask(taskId), message =>
                Message.GotTaskDragMessage({ message }),
              ),
            ],
          },
  })
