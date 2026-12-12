import { Option, pipe } from 'effect'
import { Command, Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Popover } from '@foldkit/ui'

import { type Api, type ApiError } from '../../../api/client'
import {
  type BoardColumn,
  addTask,
  findBoardColumn,
  findTaskPlacement,
  moveTask,
  taskBelow,
} from '../../../domain/board'
import { type AccessToken } from '../../../domain/session'
import { overlayFolds } from '../../../ui/overlay'
import * as BoardDetail from '../boardDetail'
import { MoveTask, NavigateToBoardTask } from './command'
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
): LoadReturn =>
  Update.foldChildInit(BoardDetail.load(boardId, token), {
    toParentModel: boardDetail =>
      modifyFields(model, {
        boardDetail: () => boardDetail,
        taskDrag: () => TaskDrag.init(),
        maybeFailedMove: () => Option.none(),
        newTask: () => NewTask.init(),
      }),
    toParentMessage: message => Message.GotBoardDetailMessage({ message }),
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
      BoardDetail.withBoardColumns(boardDetail, toNextBoardColumns),
  })

/**
 * Puts a dropped Task where it was dropped and asks the API to save it there,
 * naming the Task that ends up directly below it. The Board shows the new
 * place straight away. A drop back on the Task's own place changes nothing.
 */
const moveDroppedTask = (
  model: Model,
  droppedTask: DroppedTask,
  token: AccessToken,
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
        token,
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
const reloadChangedBoard = (
  model: Model,
  taskId: string,
  token: AccessToken,
): LoadReturn =>
  Option.match(BoardDetail.loadedBoard(model.boardDetail), {
    onNone: (): LoadReturn => ({ model }),
    onSome: ({ board, boardColumns }) => {
      const boardLoad = load(model, board.id, token)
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

const retryBoardDetail = (token: AccessToken) =>
  Update.foldChildStep({
    update: (boardDetail: BoardDetail.Model) =>
      BoardDetail.retry(boardDetail, token),
    ...boardDetailFold,
  })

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
    ClickedDismissFailedMove: () => ({
      model: modifyFields(model, { maybeFailedMove: () => Option.none() }),
    }),

    SelectedTask: ({ reference }) =>
      Option.match(BoardDetail.loadedBoard(model.boardDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: ({ board }) => ({
          model,
          commands: [NavigateToBoardTask({ boardId: board.id, reference })],
        }),
      }),

    CompletedNavigateToBoardTask: () => ({ model }),

    ClickedRetryFetchBoard: () => retryBoardDetail(token)(model),

    GotBoardDetailMessage: ({ message }) => foldBoardDetail(model, message),

    GotTaskDragMessage: ({ message }) => foldTaskDrag(token)(model, message),

    GotKeyboardControlsMessage: ({ message }) =>
      foldKeyboardControls.fold(model, message),

    GotNewTaskMessage: ({ message }) => foldNewTask(token)(model, message),

    PressedKeyboardControlsShortcut: () =>
      model.keyboardControls.isOpen
        ? foldKeyboardControls.close(model)
        : foldKeyboardControls.open(model),

    SucceededMoveTask: () => ({ model }),

    FailedMoveTask: ({ taskId, fromColumnId, fromIndex, error }) =>
      isConflict(error)
        ? reloadChangedBoard(model, taskId, token)
        : {
            model: undoMove(model, taskId, fromColumnId, fromIndex),
            commands: [
              Command.mapMessage(TaskDrag.focusTask(taskId), message =>
                Message.GotTaskDragMessage({ message }),
              ),
            ],
          },
  })
