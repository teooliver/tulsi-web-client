import { Match, Option } from 'effect'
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
} from '../../../domain/board'
import { type AccessToken } from '../../../domain/session'
import { FetchBoard, MoveTask, NavigateToBoardTask } from './command'
import { Message, OutMessage } from './message'
import { BoardDetail, FailedMove, Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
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
    boardDetail: () => BoardDetail.Loading({ boardId }),
    taskDrag: () => TaskDrag.init(),
    maybeFailedMove: () => Option.none(),
    newTask: () => NewTask.init(),
  }),
  commands: [FetchBoard({ token, boardId })],
})

/** A fetched Board only applies while it is the Board being loaded. */
const isLoadingBoard = (model: Model, boardId: string): boolean =>
  model.boardDetail._tag === 'Loading' && model.boardDetail.boardId === boardId

// MOVE

const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  Match.value(model.boardDetail).pipe(
    Match.withReturnType<Model>(),
    Match.tag('Loaded', ({ board, boardColumns }) =>
      modifyFields(model, {
        boardDetail: () =>
          BoardDetail.Loaded({
            board,
            boardColumns: toNextBoardColumns(boardColumns),
          }),
      }),
    ),
    Match.orElse(() => model),
  )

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

  return Match.value(nextModel.boardDetail).pipe(
    Match.withReturnType<Model>(),
    Match.tag('Loaded', ({ boardColumns }) =>
      modifyFields(nextModel, {
        maybeFailedMove: () => failedMoveOf(boardColumns, taskId, fromColumnId),
      }),
    ),
    Match.orElse(() => nextModel),
  )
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

const foldKeyboardControlsOutMessage = Popover.OutMessage.match<
  Update.Step<Model, Message>
>({
  Opened: () => stepModel => ({ model: stepModel }),
  Closed: () => stepModel => ({ model: stepModel }),
})

const foldKeyboardControls = Update.foldChild({
  update: Popover.update,
  read: (model: Model) => Option.some(model.keyboardControls),
  write: (model, nextKeyboardControls) =>
    modifyFields(model, { keyboardControls: () => nextKeyboardControls }),
  toParentMessage: message => Message.GotKeyboardControlsMessage({ message }),
  foldOutMessage: foldKeyboardControlsOutMessage,
})

const foldKeyboardControlsOpen = Update.foldChildStep({
  update: Popover.open,
  read: (model: Model) => Option.some(model.keyboardControls),
  write: (model, nextKeyboardControls) =>
    modifyFields(model, { keyboardControls: () => nextKeyboardControls }),
  toParentMessage: message => Message.GotKeyboardControlsMessage({ message }),
  foldOutMessage: foldKeyboardControlsOutMessage,
})

const foldKeyboardControlsClose = Update.foldChildStep({
  update: Popover.close,
  read: (model: Model) => Option.some(model.keyboardControls),
  write: (model, nextKeyboardControls) =>
    modifyFields(model, { keyboardControls: () => nextKeyboardControls }),
  toParentMessage: message => Message.GotKeyboardControlsMessage({ message }),
  foldOutMessage: foldKeyboardControlsOutMessage,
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
      ExpiredSession: () => stepModel => ({ model: stepModel }),
    }),
    toParentOutMessage: NewTask.OutMessage.match<OutMessage | undefined>({
      CreatedTask: () => undefined,
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

/** A 401 from any authorized request ends the Session. */
const handleApiError = (
  model: Model,
  error: ApiError,
  onOtherError: () => UpdateReturn,
): UpdateReturn =>
  Match.value(error).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Unauthorized', () => ({
      model,
      outMessage: OutMessage.ExpiredSession(),
    })),
    Match.orElse(onOtherError),
  )

export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchBoard: () =>
      Match.value(model.boardDetail).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Failed', ({ boardId }) => load(model, boardId, token)),
        Match.orElse(() => ({ model })),
      ),

    ClickedDismissFailedMove: () => ({
      model: modifyFields(model, { maybeFailedMove: () => Option.none() }),
    }),

    SelectedTask: ({ taskId }) =>
      Match.value(model.boardDetail).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Loaded', ({ board }) => ({
          model,
          commands: [NavigateToBoardTask({ boardId: board.id, taskId })],
        })),
        Match.orElse(() => ({ model })),
      ),

    CompletedNavigateToBoardTask: () => ({ model }),

    SucceededFetchBoard: ({ board, boardColumns }) =>
      isLoadingBoard(model, board.id)
        ? {
            model: modifyFields(model, {
              boardDetail: () => BoardDetail.Loaded({ board, boardColumns }),
            }),
          }
        : { model },

    FailedFetchBoard: ({ boardId, error }) =>
      handleApiError(model, error, () =>
        isLoadingBoard(model, boardId)
          ? {
              model: modifyFields(model, {
                boardDetail: () => BoardDetail.Failed({ boardId, error }),
              }),
            }
          : { model },
      ),

    GotTaskDragMessage: ({ message }) => foldTaskDrag(token)(model, message),

    GotKeyboardControlsMessage: ({ message }) =>
      foldKeyboardControls(model, message),

    GotNewTaskMessage: ({ message }) => foldNewTask(token)(model, message),

    PressedKeyboardControlsShortcut: () =>
      model.keyboardControls.isOpen
        ? foldKeyboardControlsClose(model)
        : foldKeyboardControlsOpen(model),

    SucceededMoveTask: () => ({ model }),

    FailedMoveTask: ({ taskId, fromColumnId, fromIndex, error }) =>
      handleApiError(model, error, () => ({
        model: undoMove(model, taskId, fromColumnId, fromIndex),
        commands: [
          Command.mapMessage(TaskDrag.focusTask(taskId), message =>
            Message.GotTaskDragMessage({ message }),
          ),
        ],
      })),
  })
