import { Option } from 'effect'
import { AsyncData } from 'foldkit'
import {
  Command,
  expectNoOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Animation, Dialog } from '@foldkit/ui'

import { ApiError } from '../../api/client'
import { ALL_TASKS } from '../../domain/shownTasks'
import { AppRoute } from '../../route'
import {
  adaSession,
  done,
  inProgress,
  launch,
  roadmap,
  toDo,
  writeSpec,
} from '../../testing/fixture'
import * as RemoteData from '../../ui/remoteData'
import * as BoardPage from './board'
import { FetchUsers } from './board/command'
import * as BoardDetail from './boardDetail'
import { FetchBoard, WaitBeforeBoardLoadingNotice } from './boardDetail/command'
import {
  FetchBoards,
  FetchProjects,
  NavigateToBoard,
  NavigateToBoards,
  ShowTasksInLink,
  WaitBeforeBoardsLoadingNotice,
  WaitBeforeProjectsLoadingNotice,
} from './command'
import * as EditTask from './editTask'
import {
  FetchChoices as EditFetchChoices,
  FetchProjects as EditFetchProjects,
  FocusEditButton,
} from './editTask/command'
import { Message } from './message'
import { init } from './model'
import * as NewBoard from './newBoard'
import {
  FetchProject,
  FetchBoards as FetchProjectPageBoards,
  WaitBeforeProjectLoadingNotice,
} from './project/command'
import { Message as ProjectPageMessage } from './project/message'
import * as TaskPage from './task'
import { FetchTask, WaitBeforeTaskLoadingNotice } from './task/command'
import { boot, changeRoute, update } from './update'

const loadingBoards = modifyFields(init(AppRoute.Boards(), adaSession), {
  boardList: () => RemoteData.unkeyed(AsyncData.Loading()),
})

describe('boards', () => {
  test('booting on Boards fetches the Boards', () => {
    const boot_ = boot(AppRoute.Boards(), adaSession)
    expect(boot_.model.boardList).toEqual(
      RemoteData.unkeyed(AsyncData.Loading()),
    )
    expect(boot_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
      WaitBeforeBoardsLoadingNotice.name,
    ])
  })

  test('moving to Boards fetches the Boards', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Home(), adaSession),
      AppRoute.Boards(),
    )
    expect(changeRoute_.model.route).toEqual(AppRoute.Boards())
    expect(changeRoute_.model.boardList).toEqual(
      RemoteData.unkeyed(AsyncData.Loading()),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
      WaitBeforeBoardsLoadingNotice.name,
    ])
  })

  test('moving to a Project fetches it with its Tasks', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Projects(), adaSession),
      AppRoute.Project({ projectId: launch.id, ...ALL_TASKS }),
    )
    expect(changeRoute_.model.projectPage.projectDetail).toEqual(
      RemoteData.loading(launch.id),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
      WaitBeforeProjectLoadingNotice.name,
      FetchProjectPageBoards.name,
    ])
  })

  test('other Tasks of the same Project do not fetch the Boards again', () => {
    const { model: onProject } = changeRoute(
      init(AppRoute.Projects(), adaSession),
      AppRoute.Project({ projectId: launch.id, ...ALL_TASKS }),
    )
    const nextPage = changeRoute(
      onProject,
      AppRoute.Project({ projectId: launch.id, ...ALL_TASKS, page: 2 }),
    )
    expect(nextPage.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
    ])
  })

  test('a submitted search goes in the link of the Project', () => {
    const { model: onProject } = changeRoute(
      init(AppRoute.Projects(), adaSession),
      AppRoute.Project({ projectId: launch.id, ...ALL_TASKS, page: 3 }),
    )
    const submitted = update(
      modifyFields(onProject, {
        projectPage: modifyFields({ searchText: () => 'spec' }),
      }),
      Message.GotProjectPageMessage({
        message: ProjectPageMessage.SubmittedSearch(),
      }),
    )
    expect(
      (submitted.commands ?? []).map(({ name, args }) => ({ name, args })),
    ).toEqual([
      {
        name: ShowTasksInLink.name,
        args: {
          projectId: launch.id,
          shownTasks: { ...ALL_TASKS, search: 'spec' },
        },
      },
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
        expect(model.boardList).toEqual(
          RemoteData.unkeyed(AsyncData.Success({ data: [roadmap] })),
        )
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
          RemoteData.unkeyed(
            AsyncData.Failure({ error: ApiError.NetworkError() }),
          ),
        )
      }),
      message(Message.ClickedRetryFetchBoards()),
      model(model => {
        expect(model.boardList).toEqual(RemoteData.unkeyed(AsyncData.Loading()))
      }),
      Command.expectExact(FetchBoards, WaitBeforeBoardsLoadingNotice),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boards: [] }),
      ),
      Command.resolve(
        WaitBeforeBoardsLoadingNotice,
        Message.CompletedWaitBeforeBoardsLoadingNotice(),
      ),
      model(model => {
        expect(model.boardList).toEqual(
          RemoteData.unkeyed(AsyncData.Success({ data: [] })),
        )
      }),
    )
  })
})

describe('going back to the Boards', () => {
  const shownBoards = modifyFields(init(AppRoute.Home(), adaSession), {
    boardList: () => RemoteData.unkeyed(AsyncData.Success({ data: [roadmap] })),
  })

  test('keeps the shown Boards while they refresh, with no loading message', () => {
    const changeRoute_ = changeRoute(shownBoards, AppRoute.Boards())
    expect(changeRoute_.model.boardList).toEqual(
      RemoteData.unkeyed(AsyncData.Refreshing({ data: [roadmap] })),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
    ])
  })

  test('keeps the shown Boards when the refresh fails', () => {
    story(
      update,
      given(changeRoute(shownBoards, AppRoute.Boards()).model),
      message(Message.FailedFetchBoards({ error: ApiError.NetworkError() })),
      model(model => {
        expect(model.boardList).toEqual(
          RemoteData.unkeyed(
            AsyncData.Stale({
              error: ApiError.NetworkError(),
              data: [roadmap],
            }),
          ),
        )
      }),
    )
  })
})

describe('the Boards loading message', () => {
  test('shows once the Boards have taken long enough', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.CompletedWaitBeforeBoardsLoadingNotice()),
      model(model => {
        expect(model.boardList.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Shown(),
        )
      }),
    )
  })

  test('stays hidden when the Boards arrived first', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.SucceededFetchBoards({ boards: [roadmap] })),
      message(Message.CompletedWaitBeforeBoardsLoadingNotice()),
      model(model => {
        expect(model.boardList.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Hidden(),
        )
      }),
    )
  })
})

describe('projects', () => {
  test('moving to Projects fetches them, waiting to say it is loading', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Home(), adaSession),
      AppRoute.Projects(),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchProjects.name,
      WaitBeforeProjectsLoadingNotice.name,
    ])
  })

  test('the Projects loading message shows once they have taken long enough', () => {
    story(
      update,
      given(
        changeRoute(init(AppRoute.Home(), adaSession), AppRoute.Projects())
          .model,
      ),
      message(Message.CompletedWaitBeforeProjectsLoadingNotice()),
      model(model => {
        expect(model.projectList.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Shown(),
        )
      }),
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
          boardList: () => RemoteData.unkeyed(AsyncData.Success({ data: [] })),
        }),
      ),
      message(createdRoadmap),
      model(model => {
        expect(model.boardList).toEqual(
          RemoteData.unkeyed(AsyncData.Success({ data: [roadmap] })),
        )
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
})

describe('board config', () => {
  test('moving to a Board config loads it', () => {
    const changeRoute_ = changeRoute(
      init(
        AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
        adaSession,
      ),
      AppRoute.BoardConfig({ boardId: roadmap.id }),
    )
    expect(changeRoute_.model.boardConfigPage.boardDetail).toEqual(
      RemoteData.loading(roadmap.id),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
    ])
  })

  test('going back to the Board from its config fetches the Board again', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.BoardConfig({ boardId: roadmap.id }), adaSession),
      AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
      FetchUsers.name,
    ])
  })
})

describe('board', () => {
  test('moving to a Board loads it', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Boards(), adaSession),
      AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
    )
    expect(changeRoute_.model.boardPage.boardDetail).toEqual(
      RemoteData.loading(roadmap.id),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
      FetchUsers.name,
    ])
  })

  test('going back to a shown Board keeps it while it refreshes', () => {
    const shownRoadmap = modifyFields(init(AppRoute.Boards(), adaSession), {
      boardPage: boardPage =>
        modifyFields(boardPage, {
          boardDetail: () =>
            RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [] }),
        }),
    })
    const changeRoute_ = changeRoute(
      shownRoadmap,
      AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
    )
    expect(changeRoute_.model.boardPage.boardDetail.data).toEqual(
      AsyncData.Refreshing({ data: { board: roadmap, boardColumns: [] } }),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
      FetchUsers.name,
    ])
  })

  test('moving to another Board does not show the previous one', () => {
    const shownRoadmap = modifyFields(init(AppRoute.Boards(), adaSession), {
      boardPage: () => BoardPage.load(BoardPage.init(), roadmap.id).model,
    })
    const changeRoute_ = changeRoute(
      shownRoadmap,
      AppRoute.Board({ boardId: 'another-board', layout: 'Columns' }),
    )
    expect(changeRoute_.model.boardPage.boardDetail).toEqual(
      RemoteData.loading('another-board'),
    )
  })
})

describe('task', () => {
  const onRoadmap = AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' })
  const onWriteSpec = AppRoute.BoardTask({
    boardId: roadmap.id,
    taskIdOrReference: writeSpec.id,
    layout: 'Columns',
  })

  const commandNames = (result: {
    commands?: ReadonlyArray<{ name: string }>
  }) => (result.commands ?? []).map(command => command.name)

  test('opening a Task over its Board fetches the Task, not the Board', () => {
    const changeRoute_ = changeRoute(init(onRoadmap, adaSession), onWriteSpec)
    expect(changeRoute_.model.taskDialog.isOpen).toBe(true)
    expect(changeRoute_.model.taskPage.taskDetail).toEqual(
      RemoteData.loading(writeSpec.id),
    )
    expect(commandNames(changeRoute_)).toEqual([
      FetchTask.name,
      WaitBeforeTaskLoadingNotice.name,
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
      WaitBeforeBoardLoadingNotice.name,
      FetchUsers.name,
      FetchTask.name,
      WaitBeforeTaskLoadingNotice.name,
      Dialog.ShowDialog.name,
    ])
  })

  test('switching the layout fetches nothing, also behind a Task', () => {
    const asList = changeRoute(
      init(onRoadmap, adaSession),
      AppRoute.Board({ boardId: roadmap.id, layout: 'List' }),
    )
    expect(commandNames(asList)).toEqual([])

    const opened = changeRoute(init(onRoadmap, adaSession), onWriteSpec)
    const openedAsList = changeRoute(
      opened.model,
      AppRoute.BoardTask({
        boardId: roadmap.id,
        taskIdOrReference: writeSpec.id,
        layout: 'List',
      }),
    )
    expect(openedAsList.model.taskDialog.isOpen).toBe(true)
    expect(commandNames(openedAsList)).not.toContain(FetchBoard.name)
    expect(commandNames(openedAsList)).not.toContain(FetchTask.name)
  })

  test('closing a Task opened from the list goes back to the list', () => {
    const onList = AppRoute.Board({ boardId: roadmap.id, layout: 'List' })
    const onWriteSpecOverList = AppRoute.BoardTask({
      boardId: roadmap.id,
      taskIdOrReference: writeSpec.id,
      layout: 'List',
    })
    story(
      update,
      given(changeRoute(init(onList, adaSession), onWriteSpecOverList).model),
      message(
        Message.GotTaskDialogMessage({
          message: Dialog.Message.RequestedClose(),
        }),
      ),
      Command.expectExact(
        Dialog.CloseDialog,
        NavigateToBoard({ boardId: roadmap.id, layout: 'List' }),
      ),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      Command.resolve(NavigateToBoard, Message.CompletedNavigateToBoard()),
    )
  })

  test('opening the Task on its own page keeps the fetched Task', () => {
    const opened = changeRoute(init(onRoadmap, adaSession), onWriteSpec)
    const changeRoute_ = changeRoute(
      opened.model,
      AppRoute.Task({ taskIdOrReference: writeSpec.id }),
    )
    expect(changeRoute_.model.taskDialog.isOpen).toBe(false)
    expect(changeRoute_.model.taskPage.taskDetail).toEqual(
      RemoteData.loading(writeSpec.id),
    )
    expect(commandNames(changeRoute_)).toEqual([Dialog.CloseDialog.name])
  })

  test('moving to a Task page fetches the Task', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Home(), adaSession),
      AppRoute.Task({ taskIdOrReference: writeSpec.id }),
    )
    expect(commandNames(changeRoute_)).toEqual([
      FetchTask.name,
      WaitBeforeTaskLoadingNotice.name,
    ])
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
})

describe('a saved Task', () => {
  const inToDo = { ...writeSpec, column_id: toDo.column.id }

  const onRoadmapWithWriteSpec = modifyFields(
    init(
      AppRoute.BoardTask({
        boardId: roadmap.id,
        taskIdOrReference: inToDo.id,
        layout: 'Columns',
      }),
      adaSession,
    ),
    {
      boardPage: boardPage =>
        modifyFields(boardPage, {
          boardDetail: () =>
            RemoteData.loaded(roadmap.id, {
              board: roadmap,
              boardColumns: [
                { column: toDo.column, tasks: [inToDo] },
                inProgress,
                done,
              ],
            }),
        }),
      taskPage: () =>
        modifyFields(TaskPage.init(), {
          taskDetail: () =>
            RemoteData.loaded(
              inToDo.id,
              TaskPage.TaskDetails.make({
                task: inToDo,
                labels: [],
                maybeAuthor: Option.none(),
                maybeAssignee: Option.none(),
                maybeProject: Option.none(),
              }),
            ),
        }),
    },
  )

  const tasksIn = (
    boardPage: BoardPage.Model,
  ): ReadonlyArray<ReadonlyArray<string>> =>
    Option.match(BoardDetail.loadedBoard(boardPage.boardDetail), {
      onNone: () => [],
      onSome: ({ boardColumns }) =>
        boardColumns.map(({ tasks }) => tasks.map(({ title }) => title)),
    })

  test('moves on the Board, and the shown Task is fetched again', () => {
    const moved = {
      ...inToDo,
      title: 'Write the full spec',
      column_id: done.column.id,
    }
    story(
      update,
      given(onRoadmapWithWriteSpec),
      message(
        Message.GotEditTaskMessage({
          message: EditTask.Message.SucceededSaveTask({
            taskId: inToDo.id,
            maybeTask: Option.some(moved),
          }),
        }),
      ),
      model(model => {
        expect(tasksIn(model.boardPage)).toEqual([
          [],
          [],
          ['Write the full spec'],
        ])
      }),
      Command.expectExact(FetchTask({ taskIdOrReference: inToDo.id })),
      Command.resolve(
        FetchTask,
        TaskPage.Message.FailedFetchTask({
          taskIdOrReference: inToDo.id,
          error: ApiError.NetworkError(),
        }),
      ),
    )
  })

  test('asking to edit the shown Task opens the Edit drawer on it', () => {
    story(
      update,
      given(onRoadmapWithWriteSpec),
      message(
        Message.GotTaskPageMessage({
          message: TaskPage.Message.ClickedEditTask(),
        }),
      ),
      Command.expectExact(FocusEditButton({ task: inToDo, labelIds: [] })),
      Command.resolve(
        FocusEditButton,
        EditTask.Message.CompletedFocusEditButton({
          task: inToDo,
          labelIds: [],
        }),
      ),
      model(model => {
        expect(EditTask.isOpen(model.editTask)).toBe(true)
      }),
      Command.resolveAll(
        [
          EditFetchProjects,
          EditTask.Message.SucceededFetchProjects({ projects: [] }),
        ],
        [
          EditFetchChoices,
          EditTask.Message.FailedFetchChoices({
            error: ApiError.NetworkError(),
          }),
        ],
        [Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()],
        [
          Animation.WaitForPaint,
          Animation.Message.CompletedWaitForPaint({ generation: 1 }),
        ],
        [
          Animation.WaitForAnimationSettled,
          Animation.Message.EndedAnimation({ generation: 1 }),
        ],
      ),
    )
  })
})

describe('a deleted Task', () => {
  const inToDo = { ...writeSpec, column_id: toDo.column.id }

  const onWriteSpecPage = modifyFields(
    init(AppRoute.Task({ taskIdOrReference: inToDo.id }), adaSession),
    {
      boardPage: boardPage =>
        modifyFields(boardPage, {
          boardDetail: () =>
            RemoteData.loaded(roadmap.id, {
              board: roadmap,
              boardColumns: [{ column: toDo.column, tasks: [inToDo] }],
            }),
        }),
    },
  )

  const deleted = (maybeBoardId: Option.Option<string>) =>
    Message.GotTaskPageMessage({
      message: TaskPage.Message.SucceededDeleteTask({
        taskId: inToDo.id,
        maybeBoardId,
      }),
    })

  test('leaves the Board and goes to the Board it was on', () => {
    story(
      update,
      given(onWriteSpecPage),
      message(deleted(Option.some(roadmap.id))),
      model(model => {
        expect(
          Option.map(
            BoardDetail.loadedBoard(model.boardPage.boardDetail),
            ({ boardColumns }) => boardColumns.map(({ tasks }) => tasks.length),
          ),
        ).toEqual(Option.some([0]))
      }),
      Command.expectExact(
        NavigateToBoard({ boardId: roadmap.id, layout: 'Columns' }),
      ),
      Command.resolve(NavigateToBoard, Message.CompletedNavigateToBoard()),
    )
  })

  test('goes back to the list when it was open over the list', () => {
    story(
      update,
      given(
        modifyFields(onWriteSpecPage, {
          route: () =>
            AppRoute.BoardTask({
              boardId: roadmap.id,
              taskIdOrReference: inToDo.id,
              layout: 'List',
            }),
        }),
      ),
      message(deleted(Option.some(roadmap.id))),
      Command.expectExact(
        NavigateToBoard({ boardId: roadmap.id, layout: 'List' }),
      ),
      Command.resolve(NavigateToBoard, Message.CompletedNavigateToBoard()),
    )
  })

  test('goes to the Boards page when it was on no Board', () => {
    story(
      update,
      given(onWriteSpecPage),
      message(deleted(Option.none())),
      Command.expectExact(NavigateToBoards()),
      Command.resolve(NavigateToBoards, Message.CompletedNavigateToBoards()),
    )
  })
})
