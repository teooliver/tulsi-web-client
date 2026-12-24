import { Option } from 'effect'
import { AsyncData } from 'foldkit'
import { Command, given, message, model, story } from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { Dialog } from '@foldkit/ui'

import { ApiError } from './api/client'
import {
  ForgetStoredSession,
  LogError,
  LogOut,
  RedirectToHome,
  RedirectToLogIn,
  RestoreSession,
} from './command'
import { ALL_TASKS } from './domain/shownTasks'
import { init } from './main'
import { Message } from './message'
import { LoggedIn, LoggedOut, Restoring } from './model'
import { FetchUsers } from './page/loggedIn/board/command'
import {
  FetchBoard,
  WaitBeforeBoardLoadingNotice,
} from './page/loggedIn/boardDetail/command'
import {
  FetchBoards,
  FetchProjects,
  WaitBeforeBoardsLoadingNotice,
  WaitBeforeProjectsLoadingNotice,
} from './page/loggedIn/command'
import { Message as LoggedInMessage } from './page/loggedIn/message'
import { ProjectDetails } from './page/loggedIn/project'
import {
  FetchProject,
  FetchBoards as FetchProjectPageBoards,
  WaitBeforeProjectLoadingNotice,
} from './page/loggedIn/project/command'
import { Message as ProjectPageMessage } from './page/loggedIn/project/message'
import {
  FetchTask,
  WaitBeforeTaskLoadingNotice,
} from './page/loggedIn/task/command'
import { AppRoute, urlToAppRoute } from './route'
import { adaSession, launch, roadmap, writeSpec } from './testing/fixture'
import * as RemoteData from './ui/remoteData'
import { update } from './update'

const url = (pathname: string) => ({
  protocol: 'http:',
  host: 'localhost:3000',
  port: Option.some('3000'),
  pathname,
  search: Option.none(),
  hash: Option.none(),
})

const restoringAt = (pathname: string) =>
  Restoring({ route: urlToAppRoute(url(pathname)) })

describe('init', () => {
  test('a page load asks the API for a Session and shows it is loading', () => {
    const init_ = init(url('/boards'))
    expect(init_.model).toEqual(Restoring({ route: AppRoute.Boards() }))
    expect(init_.commands?.map(command => command.name)).toEqual([
      ForgetStoredSession.name,
      RestoreSession.name,
    ])
  })
})

const commandNames = (return_: ReturnType<typeof update>) =>
  return_.commands?.map(command => command.name) ?? []

const restoredSession = Message.SucceededRestoreSession({ session: adaSession })

const noSession = Message.FailedRestoreSession({
  error: ApiError.Unauthorized(),
})

describe('restoring a Session', () => {
  test('a restored Session on Home shows Home', () => {
    const restored = update(restoringAt('/'), restoredSession)
    expect(restored.model).toEqual(LoggedIn.init(AppRoute.Home(), adaSession))
    expect(commandNames(restored)).toEqual([])
  })

  test('a restored Session on Boards fetches the Boards', () => {
    const restored = update(restoringAt('/boards'), restoredSession)
    expect(restored.model._tag === 'LoggedIn' && restored.model.route).toEqual(
      AppRoute.Boards(),
    )
    expect(commandNames(restored)).toEqual([
      FetchBoards.name,
      WaitBeforeBoardsLoadingNotice.name,
    ])
  })

  test('a restored Session on Projects fetches the Projects', () => {
    const restored = update(restoringAt('/projects'), restoredSession)
    expect(commandNames(restored)).toEqual([
      FetchProjects.name,
      WaitBeforeProjectsLoadingNotice.name,
    ])
  })

  test('a restored Session on a Project page fetches that Project', () => {
    const restored = update(
      restoringAt(`/projects/${launch.id}`),
      restoredSession,
    )
    expect(restored.model.route).toEqual(
      AppRoute.Project({ projectId: launch.id, ...ALL_TASKS }),
    )
    expect(commandNames(restored)).toEqual([
      FetchProject.name,
      WaitBeforeProjectLoadingNotice.name,
      FetchProjectPageBoards.name,
    ])
  })

  test('a restored Session on a Board fetches that Board', () => {
    const restored = update(
      restoringAt(`/boards/${roadmap.id}`),
      restoredSession,
    )
    expect(restored.model._tag === 'LoggedIn' && restored.model.route).toEqual(
      AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
    )
    expect(commandNames(restored)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
      FetchUsers.name,
    ])
  })

  test('a restored Session keeps the layout of the Board', () => {
    const restored = update(
      Restoring({
        route: AppRoute.Board({ boardId: roadmap.id, layout: 'List' }),
      }),
      restoredSession,
    )
    expect(restored.model._tag === 'LoggedIn' && restored.model.route).toEqual(
      AppRoute.Board({ boardId: roadmap.id, layout: 'List' }),
    )
  })

  test('a restored Session on a Task over its Board fetches both', () => {
    const restored = update(
      restoringAt(`/boards/${roadmap.id}/tasks/${writeSpec.id}`),
      restoredSession,
    )
    expect(commandNames(restored)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
      FetchUsers.name,
      FetchTask.name,
      WaitBeforeTaskLoadingNotice.name,
      Dialog.ShowDialog.name,
    ])
  })

  test('a restored Session on a Task page fetches that Task', () => {
    const restored = update(
      restoringAt(`/tasks/${writeSpec.id}`),
      restoredSession,
    )
    expect(commandNames(restored)).toEqual([
      FetchTask.name,
      WaitBeforeTaskLoadingNotice.name,
    ])
  })

  test('a restored Session on the Log in page redirects Home', () => {
    const restored = update(restoringAt('/log-in'), restoredSession)
    expect(restored.model).toEqual(LoggedIn.init(AppRoute.Home(), adaSession))
    expect(commandNames(restored)).toEqual([RedirectToHome.name])
  })

  test('without a Session, Home stays on Home', () => {
    const notRestored = update(restoringAt('/'), noSession)
    expect(notRestored.model).toEqual(LoggedOut.init(AppRoute.Home()))
    expect(commandNames(notRestored)).toEqual([])
  })

  test('without a Session, Boards redirects to Log in', () => {
    const notRestored = update(restoringAt('/boards'), noSession)
    expect(notRestored.model).toEqual(LoggedOut.init(AppRoute.LogIn()))
    expect(commandNames(notRestored)).toEqual([RedirectToLogIn.name])
  })

  test('without a Session, Register stays on Register', () => {
    const notRestored = update(restoringAt('/register'), noSession)
    expect(notRestored.model).toEqual(LoggedOut.init(AppRoute.Register()))
    expect(commandNames(notRestored)).toEqual([])
  })

  test('a refresh that fails for another reason shows Log in and logs the error', () => {
    const failed = update(
      restoringAt('/boards'),
      Message.FailedRestoreSession({ error: ApiError.NetworkError() }),
    )
    expect(failed.model).toEqual(LoggedOut.init(AppRoute.LogIn()))
    expect(commandNames(failed)).toEqual([RedirectToLogIn.name, LogError.name])
  })

  test('moving to another page while restoring restores to that page', () => {
    story(
      update,
      given(restoringAt('/')),
      message(Message.ChangedUrl({ url: url('/projects') })),
      Command.expectNone(),
      message(restoredSession),
      Command.expectExact(FetchProjects, WaitBeforeProjectsLoadingNotice),
      Command.resolve(
        FetchProjects,
        LoggedInMessage.SucceededFetchProjects({ projects: [launch] }),
      ),
      Command.resolve(
        WaitBeforeProjectsLoadingNotice,
        LoggedInMessage.CompletedWaitBeforeProjectsLoadingNotice(),
      ),
    )
  })

  test('a restored Session after the app has started is ignored', () => {
    const loggedOut = LoggedOut.init(AppRoute.LogIn())
    story(
      update,
      given(loggedOut),
      message(restoredSession),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(loggedOut)
      }),
    )
  })
})

describe('update', () => {
  test('a logged-out visitor can move from Home to Log in and Register', () => {
    story(
      update,
      given(LoggedOut.init(AppRoute.Home())),
      message(Message.ChangedUrl({ url: url('/log-in') })),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(LoggedOut.init(AppRoute.LogIn()))
      }),
      message(Message.ChangedUrl({ url: url('/') })),
      message(Message.ChangedUrl({ url: url('/register') })),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(LoggedOut.init(AppRoute.Register()))
      }),
    )
  })

  test('a logged-out visitor moving to a page that needs a Session goes to Log in', () => {
    story(
      update,
      given(LoggedOut.init(AppRoute.Home())),
      message(Message.ChangedUrl({ url: url('/projects') })),
      Command.expectExact(RedirectToLogIn),
      Command.resolve(RedirectToLogIn, Message.CompletedNavigateInternal()),
    )
  })

  test('moving to Boards fetches the Boards', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ChangedUrl({ url: url('/boards') })),
      Command.expectExact(FetchBoards, WaitBeforeBoardsLoadingNotice),
      model(model => {
        expect(model.route).toEqual(AppRoute.Boards())
      }),
      Command.resolve(
        FetchBoards,
        LoggedInMessage.SucceededFetchBoards({ boards: [] }),
      ),
      Command.resolve(
        WaitBeforeBoardsLoadingNotice,
        LoggedInMessage.CompletedWaitBeforeBoardsLoadingNotice(),
      ),
      model(model => {
        expect(model._tag === 'LoggedIn' && model.boardList).toEqual(
          RemoteData.unkeyed(AsyncData.Success({ data: [] })),
        )
      }),
    )
  })

  test('moving to Projects fetches the Projects', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ChangedUrl({ url: url('/projects') })),
      Command.expectExact(FetchProjects, WaitBeforeProjectsLoadingNotice),
      model(model => {
        expect(model.route).toEqual(AppRoute.Projects())
      }),
      Command.resolve(
        FetchProjects,
        LoggedInMessage.SucceededFetchProjects({ projects: [launch] }),
      ),
      Command.resolve(
        WaitBeforeProjectsLoadingNotice,
        LoggedInMessage.CompletedWaitBeforeProjectsLoadingNotice(),
      ),
      model(model => {
        expect(model._tag === 'LoggedIn' && model.projectList).toEqual(
          RemoteData.unkeyed(AsyncData.Success({ data: [launch] })),
        )
      }),
    )
  })

  test('moving to a Project page fetches that Project', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Projects(), adaSession)),
      message(Message.ChangedUrl({ url: url(`/projects/${launch.id}`) })),
      Command.expectExact(
        FetchProject,
        WaitBeforeProjectLoadingNotice,
        FetchProjectPageBoards,
      ),
      Command.resolve(
        FetchProjectPageBoards,
        ProjectPageMessage.SucceededFetchBoards({ boardsWithColumns: [] }),
      ),
      model(model => {
        expect(model.route).toEqual(
          AppRoute.Project({ projectId: launch.id, ...ALL_TASKS }),
        )
      }),
      Command.resolve(
        FetchProject,
        ProjectPageMessage.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: ProjectDetails.make({
            project: launch,
            shownTasks: ALL_TASKS,
            tasks: [],
            totalTasks: 0,
          }),
        }),
      ),
      Command.resolve(
        WaitBeforeProjectLoadingNotice,
        ProjectPageMessage.CompletedWaitBeforeProjectLoadingNotice({
          projectId: launch.id,
        }),
      ),
    )
  })

  test('a Session the API ended shows Log in', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ExpiredSession()),
      Command.expectExact(RedirectToLogIn),
      model(model => {
        expect(model).toEqual(LoggedOut.init(AppRoute.LogIn()))
      }),
      Command.resolve(RedirectToLogIn, Message.CompletedNavigateInternal()),
    )
  })

  test('an ended Session while logged out is ignored', () => {
    const loggedOut = LoggedOut.init(AppRoute.LogIn())
    story(
      update,
      given(loggedOut),
      message(Message.ExpiredSession()),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(loggedOut)
      }),
    )
  })

  test('Log out revokes the Session with the API and shows Log in', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(
        Message.GotLoggedInMessage({
          message: LoggedInMessage.ClickedLogOut(),
        }),
      ),
      Command.expectExact(LogOut, RedirectToLogIn),
      model(model => {
        expect(model).toEqual(LoggedOut.init(AppRoute.LogIn()))
      }),
      Command.resolveAll(
        [LogOut, Message.CompletedLogOut()],
        [RedirectToLogIn, Message.CompletedNavigateInternal()],
      ),
    )
  })

  test('a failed Log out request still logs the User out and logs the error', () => {
    story(
      update,
      given(LoggedOut.init(AppRoute.LogIn())),
      message(Message.FailedLogOut({ error: ApiError.NetworkError() })),
      Command.expectExact(LogError),
      model(model => {
        expect(model._tag).toBe('LoggedOut')
      }),
      Command.resolve(LogError, Message.CompletedLogError()),
    )
  })
})
