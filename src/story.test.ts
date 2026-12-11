import { Option } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { Dialog } from '@foldkit/ui'

import { ApiError } from './api/client'
import { ClearSession, RedirectToHome, RedirectToSignIn } from './command'
import { makeAccessToken } from './domain/session'
import { init } from './main'
import { Message } from './message'
import { SignedIn, SignedOut } from './model'
import { FetchBoard } from './page/signedIn/boardDetail/command'
import {
  FetchBoards,
  FetchCurrentUser,
  FetchProjects,
} from './page/signedIn/command'
import { Message as SignedInMessage } from './page/signedIn/message'
import { FetchTask } from './page/signedIn/task/command'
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
  test('without a Session, Home redirects to sign in', () => {
    const init_ = init({ maybeSession: Option.none() }, url('/'))
    expect(init_.model._tag).toBe('SignedOut')
    expect(init_.commands?.map(command => command.name)).toEqual([
      RedirectToSignIn.name,
    ])
  })

  test('a restored Session is verified against the API', () => {
    const init_ = init({ maybeSession: Option.some(adaSession) }, url('/'))
    expect(init_.model._tag).toBe('SignedIn')
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
    ])
  })

  test('a restored Session on Boards verifies it and fetches the Boards', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url('/boards'),
    )
    expect(init_.model._tag === 'SignedIn' && init_.model.route).toEqual(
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
    expect(init_.model._tag === 'SignedIn' && init_.model.route).toEqual(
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
    expect(init_.model._tag === 'SignedIn' && init_.model.route).toEqual(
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
    expect(init_.model._tag === 'SignedIn' && init_.model.route).toEqual(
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
    expect(init_.model._tag === 'SignedIn' && init_.model.route).toEqual(
      AppRoute.Task({ taskIdOrReference: writeSpec.id }),
    )
    expect(init_.commands?.map(command => command.name)).toEqual([
      FetchCurrentUser.name,
      FetchTask.name,
    ])
  })

  test('a restored Session on the sign in page redirects Home', () => {
    const init_ = init(
      { maybeSession: Option.some(adaSession) },
      url('/sign-in'),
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
      given(SignedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ChangedUrl({ url: url('/boards') })),
      Command.expectExact(FetchBoards),
      model(model => {
        expect(model.route).toEqual(AppRoute.Boards())
      }),
      Command.resolve(
        FetchBoards,
        SignedInMessage.SucceededFetchBoards({ boards: [] }),
      ),
      model(model => {
        expect(model._tag === 'SignedIn' && model.boardList).toEqual(
          SignedIn.BoardList.Success({ data: [] }),
        )
      }),
    )
  })

  test('moving to Projects fetches the Projects', () => {
    story(
      update,
      given(SignedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ChangedUrl({ url: url('/projects') })),
      Command.expectExact(FetchProjects),
      model(model => {
        expect(model.route).toEqual(AppRoute.Projects())
      }),
      Command.resolve(
        FetchProjects,
        SignedInMessage.SucceededFetchProjects({ projects: [launch] }),
      ),
      model(model => {
        expect(model._tag === 'SignedIn' && model.projectList).toEqual(
          SignedIn.ProjectList.Success({ data: [launch] }),
        )
      }),
    )
  })

  test('a rejected access token of the current Session signs the User out', () => {
    story(
      update,
      given(SignedIn.init(AppRoute.Home(), adaSession)),
      message(Message.ExpiredSession({ token: adaSession.token })),
      Command.expectExact(ClearSession, RedirectToSignIn),
      model(model => {
        expect(model._tag).toBe('SignedOut')
        expect(model.route).toEqual(AppRoute.SignIn())
      }),
      Command.resolveAll(
        [ClearSession, Message.SucceededClearSession()],
        [RedirectToSignIn, Message.CompletedNavigateInternal()],
      ),
    )
  })

  test('a rejected access token from an earlier Session is ignored', () => {
    const signedIn = SignedIn.init(AppRoute.Home(), adaSession)
    story(
      update,
      given(signedIn),
      message(
        Message.ExpiredSession({ token: makeAccessToken('earlier-token') }),
      ),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(signedIn)
      }),
    )
  })

  test('a rejected access token while signed out is ignored', () => {
    const signedOut = SignedOut.init(AppRoute.SignIn())
    story(
      update,
      given(signedOut),
      message(Message.ExpiredSession({ token: adaSession.token })),
      Command.expectNone(),
      model(model => {
        expect(model).toEqual(signedOut)
      }),
    )
  })

  test('a network failure while verifying keeps the User signed in', () => {
    story(
      update,
      given(SignedIn.init(AppRoute.Home(), adaSession)),
      message(
        Message.GotSignedInMessage({
          message: SignedInMessage.FailedFetchCurrentUser({
            error: ApiError.NetworkError(),
          }),
        }),
      ),
      Command.expectNone(),
      model(model => {
        expect(model._tag).toBe('SignedIn')
      }),
    )
  })

  test('verifying refreshes the User', () => {
    story(
      update,
      given(SignedIn.init(AppRoute.Home(), adaSession)),
      message(
        Message.GotSignedInMessage({
          message: SignedInMessage.SucceededFetchCurrentUser({
            user: { ...ada, name: 'Ada Lovelace' },
          }),
        }),
      ),
      model(model => {
        expect(model._tag === 'SignedIn' && model.session.user.name).toBe(
          'Ada Lovelace',
        )
      }),
    )
  })
})
