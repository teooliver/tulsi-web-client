import { Option } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { Dialog } from '@foldkit/ui'

import { ApiError } from './api/client'
import { ClearSession, RedirectToHome, RedirectToLogIn } from './command'
import { makeAccessToken } from './domain/session'
import { init } from './main'
import { Message } from './message'
import { LoggedIn, LoggedOut } from './model'
import { FetchBoard } from './page/loggedIn/boardDetail/command'
import {
  FetchBoards,
  FetchCurrentUser,
  FetchProjects,
} from './page/loggedIn/command'
import { Message as LoggedInMessage } from './page/loggedIn/message'
import { FetchTask } from './page/loggedIn/task/command'
import { AppRoute } from './route'
import { ada, adaSession, launch, roadmap, writeSpec } from './testing/fixture'
import { update } from './update'

const url = (pathname: string) => ({
  protocol: 'http:',
  host: 'localhost:3000',
  port: Option.some('3000'),
  pathname,
  search: Option.none(),
  hash: Option.none(),
})

describe('init', () => {
  test('without a Session, Home redirects to log in', () => {
    const init_ = init({ maybeSession: Option.none() }, url('/'))
    expect(init_.model._tag).toBe('LoggedOut')
    expect(init_.commands?.map(command => command.name)).toEqual([
      RedirectToLogIn.name,
    ])
  })

  test('a restored Session is verified against the API', () => {
    const init_ = init({ maybeSession: Option.some(adaSession) }, url('/'))
    expect(init_.model._tag).toBe('LoggedIn')
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
    ])
  })

  test('a restored Session on Boards verifies it and fetches the Boards', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url('/boards'),
    )
    expect(init_.model._tag === 'LoggedIn' && init_.model.route).toEqual(
      AppRoute.Boards(),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      FetchBoards.name,
    ])
  })

  test('a restored Session on Projects verifies it and fetches the Projects', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url('/projects'),
    )
    expect(init_.model._tag === 'LoggedIn' && init_.model.route).toEqual(
      AppRoute.Projects(),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      FetchProjects.name,
    ])
  })

  test('a restored Session on a Board fetches that Board', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url(`/boards/${roadmap.id}`),
    )
    expect(init_.model._tag === 'LoggedIn' && init_.model.route).toEqual(
      AppRoute.Board({ boardId: roadmap.id }),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      FetchBoard.name,
    ])
  })

  test('a restored Session on a Task over its Board fetches both', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url(`/boards/${roadmap.id}/tasks/${writeSpec.id}`),
    )
    expect(init_.model._tag === 'LoggedIn' && init_.model.route).toEqual(
      AppRoute.BoardTask({
        boardId: roadmap.id,
        taskIdOrReference: writeSpec.id,
      }),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      FetchBoard.name,
      FetchTask.name,
      Dialog.ShowDialog.name,
    ])
  })

  test('a restored Session on a Task page fetches that Task', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url(`/tasks/${writeSpec.id}`),
    )
    expect(init_.model._tag === 'LoggedIn' && init_.model.route).toEqual(
      AppRoute.Task({ taskIdOrReference: writeSpec.id }),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      FetchTask.name,
    ])
  })

  test('a restored Session on the log in page redirects Home', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url('/log-in'),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      RedirectToHome.name,
    ])
  })
})

describe('update', () => {
  test('moving to Boards fetches the Boards', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ChangedUrl({ url: url('/boards') })),
      Command.expectExact(FetchBoards),
      model(model => {
        expect(model.route).toEqual(AppRoute.Boards())
      }),
      Command.resolve(
        FetchBoards,
        LoggedInMessage.SucceededFetchBoards({ boards: [] }),
      ),
      model(model => {
        expect(model._tag === 'LoggedIn' && model.boardList).toEqual(
          LoggedIn.BoardList.Success({ data: [] }),
        )
      }),
    )
  })

  test('moving to Projects fetches the Projects', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ChangedUrl({ url: url('/projects') })),
      Command.expectExact(FetchProjects),
      model(model => {
        expect(model.route).toEqual(AppRoute.Projects())
      }),
      Command.resolve(
        FetchProjects,
        LoggedInMessage.SucceededFetchProjects({ projects: [launch] }),
      ),
      model(model => {
        expect(model._tag === 'LoggedIn' && model.projectList).toEqual(
          LoggedIn.ProjectList.Success({ data: [launch] }),
        )
      }),
    )
  })

  test('a rejected access token of the current Session signs the User out', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ExpiredSession({ token: adaSession.token })),
      Command.expectExact(ClearSession, RedirectToLogIn),
      model(model => {
        expect(model._tag).toBe('LoggedOut')
        expect(model.route).toEqual(AppRoute.LogIn())
      }),
      Command.resolveAll(
        [ClearSession, Message.SucceededClearSession()],
        [RedirectToLogIn, Message.CompletedNavigateInternal()],
      ),
    )
  })

  test('a rejected access token from an earlier Session is ignored', () => {
    const loggedIn = LoggedIn.init(AppRoute.Home(), adaSession)
    story(
      update,
      given(loggedIn),
      message(
        Message.ExpiredSession({ token: makeAccessToken('earlier-token') }),
      ),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(loggedIn)
      }),
    )
  })

  test('a rejected access token while logged out is ignored', () => {
    const loggedOut = LoggedOut.init(AppRoute.LogIn())
    story(
      update,
      given(loggedOut),
      message(Message.ExpiredSession({ token: adaSession.token })),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(loggedOut)
      }),
    )
  })

  test('a network failure while verifying keeps the User logged in', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(
        Message.GotLoggedInMessage({
          message: LoggedInMessage.FailedFetchCurrentUser({
            error: ApiError.NetworkError(),
          }),
        }),
      ),
      Command.expectNone(),
      model(model => {
        expect(model._tag).toBe('LoggedIn')
      }),
    )
  })

  test('verifying refreshes the User', () => {
    story(
      update,
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      message(
        Message.GotLoggedInMessage({
          message: LoggedInMessage.SucceededFetchCurrentUser({
            user: { ...ada, name: 'Ada Lovelace' },
          }),
        }),
      ),
      model(model => {
        expect(model._tag === 'LoggedIn' && model.session.user.name).toBe(
          'Ada Lovelace',
        )
      }),
    )
  })
})
