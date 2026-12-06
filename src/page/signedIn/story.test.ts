import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../api/client'
import { AppRoute } from '../../route'
import { adaSession, roadmap, writeSpec } from '../../testing/fixture'
import * as BoardPage from './board'
import { FetchBoard } from './board/command'
import { FetchBoardConfig } from './boardConfig/command'
import { FetchBoards, NavigateToBoard } from './command'
import { Message, OutMessage } from './message'
import { BoardList, init } from './model'
import * as NewBoard from './newBoard'
import * as TaskPage from './task'
import { FetchTask } from './task/command'
import { boot, changeRoute, update } from './update'

const loadingBoards = modifyFields(init(AppRoute.Boards(), adaSession), {
  boardList: () => BoardList.Loading(),
})

describe('boards', () => {
  test('booting on Boards fetches the Boards', () => {
    const boot_ = boot(AppRoute.Boards(), adaSession)
    expect(boot_.model.boardList).toEqual(BoardList.Loading())
    expect(boot_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
    ])
  })

  test('moving to Boards fetches the Boards', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Home(), adaSession),
      AppRoute.Boards(),
    )
    expect(changeRoute_.model.route).toEqual(AppRoute.Boards())
    expect(changeRoute_.model.boardList).toEqual(BoardList.Loading())
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
    ])
  })

  test('moving Home fetches nothing', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Boards(), adaSession),
      AppRoute.Home(),
    )
    expect(changeRoute_.commands ?? []).toEqual([])
  })

  test('fetched Boards are shown', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.SucceededFetchBoards({ boards: [roadmap] })),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loaded({ boards: [roadmap] }))
      }),
      expectNoOutMessage(),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.FailedFetchBoards({ error: ApiError.NetworkError() })),
      model(model => {
        expect(model.boardList).toEqual(
          BoardList.Failed({ error: ApiError.NetworkError() }),
        )
      }),
      message(Message.ClickedRetryFetchBoards()),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loading())
      }),
      Command.expectExact(FetchBoards),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boards: [] }),
      ),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loaded({ boards: [] }))
      }),
    )
  })

  test('a rejected Session while fetching expires the Session', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.FailedFetchBoards({ error: ApiError.Unauthorized() })),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})

describe('new Board', () => {
  const createdRoadmap = Message.GotNewBoardMessage({
    message: NewBoard.Message.SucceededCreateBoard({ board: roadmap }),
  })

  test('a created Board joins the shown Boards', () => {
    story(
      update,
      given(
        modifyFields(init(AppRoute.Boards(), adaSession), {
          boardList: () => BoardList.Loaded({ boards: [] }),
        }),
      ),
      message(createdRoadmap),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loaded({ boards: [roadmap] }))
      }),
      expectNoOutMessage(),
    )
  })

  test('a Board created before the Boards are shown fetches them', () => {
    story(
      update,
      given(loadingBoards),
      message(createdRoadmap),
      Command.expectExact(FetchBoards),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boards: [roadmap] }),
      ),
    )
  })

  test('a rejected Session while creating expires the Session', () => {
    story(
      update,
      given(loadingBoards),
      message(
        Message.GotNewBoardMessage({
          message: NewBoard.Message.FailedCreateBoard({
            error: ApiError.Unauthorized(),
          }),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})

describe('board config', () => {
  test('moving to a Board config loads it', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Board({ boardId: roadmap.id }), adaSession),
      AppRoute.BoardConfig({ boardId: roadmap.id }),
    )
    expect(changeRoute_.model.boardConfigPage.boardDetail).toEqual(
      BoardPage.BoardDetail.Loading({ boardId: roadmap.id }),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoardConfig.name,
    ])
  })

  test('going back to the Board from its config fetches the Board again', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.BoardConfig({ boardId: roadmap.id }), adaSession),
      AppRoute.Board({ boardId: roadmap.id }),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
    ])
  })
})

describe('board', () => {
  test('moving to a Board loads it', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Boards(), adaSession),
      AppRoute.Board({ boardId: roadmap.id }),
    )
    expect(changeRoute_.model.boardPage.boardDetail).toEqual(
      BoardPage.BoardDetail.Loading({ boardId: roadmap.id }),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
    ])
  })
})

describe('task', () => {
  const onRoadmap = AppRoute.Board({ boardId: roadmap.id })
  const onWriteSpec = AppRoute.BoardTask({
    boardId: roadmap.id,
    taskId: writeSpec.id,
  })

  const commandNames = (result: {
    commands?: ReadonlyArray<{ name: string }>
  }) => (result.commands ?? []).map(command => command.name)

  test('opening a Task over its Board fetches the Task, not the Board', () => {
    const changeRoute_ = changeRoute(init(onRoadmap, adaSession), onWriteSpec)
    expect(changeRoute_.model.taskDialog.isOpen).toBe(true)
    expect(changeRoute_.model.taskPage.taskDetail).toEqual(
      TaskPage.TaskDetail.Loading({ taskId: writeSpec.id }),
    )
    expect(commandNames(changeRoute_)).toEqual([
      FetchTask.name,
      Dialog.ShowDialog.name,
    ])
  })

  test('closing the Task goes back to the Board without fetching it', () => {
    const opened = changeRoute(init(onRoadmap, adaSession), onWriteSpec)
    const changeRoute_ = changeRoute(opened.model, onRoadmap)
    expect(changeRoute_.model.taskDialog.isOpen).toBe(false)
    expect(commandNames(changeRoute_)).toEqual([Dialog.CloseDialog.name])
  })

  test('booting on a Task over its Board fetches both and opens the Task', () => {
    const boot_ = boot(onWriteSpec, adaSession)
    expect(boot_.model.taskDialog.isOpen).toBe(true)
    expect(commandNames(boot_)).toEqual([
      FetchBoard.name,
      FetchTask.name,
      Dialog.ShowDialog.name,
    ])
  })

  test('opening the Task on its own page keeps the fetched Task', () => {
    const opened = changeRoute(init(onRoadmap, adaSession), onWriteSpec)
    const changeRoute_ = changeRoute(
      opened.model,
      AppRoute.Task({ taskId: writeSpec.id }),
    )
    expect(changeRoute_.model.taskDialog.isOpen).toBe(false)
    expect(changeRoute_.model.taskPage.taskDetail).toEqual(
      TaskPage.TaskDetail.Loading({ taskId: writeSpec.id }),
    )
    expect(commandNames(changeRoute_)).toEqual([Dialog.CloseDialog.name])
  })

  test('moving to a Task page fetches the Task', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Home(), adaSession),
      AppRoute.Task({ taskId: writeSpec.id }),
    )
    expect(commandNames(changeRoute_)).toEqual([FetchTask.name])
  })

  test('a person closing the Task dialog goes back to the Board', () => {
    story(
      update,
      given(changeRoute(init(onRoadmap, adaSession), onWriteSpec).model),
      message(
        Message.GotTaskDialogMessage({
          message: Dialog.Message.RequestedClose(),
        }),
      ),
      model(model => {
        expect(model.taskDialog.isOpen).toBe(false)
      }),
      Command.expectExact(Dialog.CloseDialog, NavigateToBoard),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      Command.resolve(NavigateToBoard, Message.CompletedNavigateToBoard()),
    )
  })

  test('a rejected Session while fetching the Task expires the Session', () => {
    story(
      update,
      given(changeRoute(init(onRoadmap, adaSession), onWriteSpec).model),
      message(
        Message.GotTaskPageMessage({
          message: TaskPage.Message.FailedFetchTask({
            taskId: writeSpec.id,
            error: ApiError.Unauthorized(),
          }),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})
