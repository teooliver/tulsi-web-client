import { Option } from 'effect'
import { AsyncData } from 'foldkit'
import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import {
  buildSidebarOnLaunch,
  launch,
  writeSpecOnLaunch,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { FetchProject, WaitBeforeProjectLoadingNotice } from './command'
import { Message, OutMessage } from './message'
import { type Model, ProjectDetails, init } from './model'
import { load, update as projectUpdate } from './update'

const update = (model: Model, message: Message) => projectUpdate(model, message)

const launchDetails = ProjectDetails.make({
  project: launch,
  search: '',
  page: 1,
  tasks: [writeSpecOnLaunch],
  totalTasks: 21,
})

const commandsOf = ({ commands = [] }: ReturnType<typeof update>) =>
  commands.map(({ name, args }) => ({ name, args }))

const loadingLaunch = load(init(), launch.id, { search: '', page: 1 }).model

const secondPage = ProjectDetails.make({
  project: launch,
  search: '',
  page: 2,
  tasks: [buildSidebarOnLaunch],
  totalTasks: 21,
})

const loadedLaunch: Model = {
  search: '',
  page: 1,
  searchText: '',
  projectDetail: RemoteData.loaded(launch.id, launchDetails),
}

describe('project page', () => {
  test('loading a Project fetches it with its Tasks', () => {
    const load_ = load(init(), launch.id, { search: '', page: 1 })
    expect(load_.model.projectDetail).toEqual(RemoteData.loading(launch.id))
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
      WaitBeforeProjectLoadingNotice.name,
    ])
  })

  test('loading the shown Project again keeps it while it refreshes', () => {
    const load_ = load(loadedLaunch, launch.id, { search: '', page: 1 })
    expect(load_.model.projectDetail.data).toEqual(
      AsyncData.Refreshing({ data: launchDetails }),
    )
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
    ])
  })

  test('loading another Project drops the shown one', () => {
    const load_ = load(loadedLaunch, 'another-project', { search: '', page: 1 })
    expect(load_.model.projectDetail).toEqual(
      RemoteData.loading('another-project'),
    )
  })

  test('the loading message shows once the Project has taken long enough', () => {
    story(
      update,
      given(loadingLaunch),
      message(
        Message.CompletedWaitBeforeProjectLoadingNotice({
          projectId: launch.id,
        }),
      ),
      model(model => {
        expect(model.projectDetail.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Shown(),
        )
      }),
    )
  })

  test('a fetched Project is shown', () => {
    story(
      update,
      given(loadingLaunch),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: launchDetails,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loaded(launch.id, launchDetails),
        )
      }),
    )
  })

  test('a Project fetched after moving on to another Project is ignored', () => {
    story(
      update,
      given(load(init(), 'another-project', { search: '', page: 1 }).model),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: launchDetails,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loading('another-project'),
        )
      }),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingLaunch),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          search: '',
          page: 1,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.failed(launch.id, ApiError.NetworkError()),
        )
      }),
      message(Message.ClickedRetryFetchProject()),
      model(model => {
        expect(model.projectDetail).toEqual(RemoteData.loading(launch.id))
      }),
      Command.expectExact(FetchProject, WaitBeforeProjectLoadingNotice),
      Command.resolve(
        FetchProject,
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: launchDetails,
        }),
      ),
      Command.resolve(
        WaitBeforeProjectLoadingNotice,
        Message.CompletedWaitBeforeProjectLoadingNotice({
          projectId: launch.id,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loaded(launch.id, launchDetails),
        )
      }),
    )
  })

  test('moving to another page keeps the shown page until the new one arrives', () => {
    const load_ = load(loadedLaunch, launch.id, { search: '', page: 2 })
    expect(commandsOf(load_)).toEqual([
      {
        name: FetchProject.name,
        args: { projectId: launch.id, search: '', page: 2 },
      },
    ])
    story(
      update,
      given(load_.model),
      model(model => {
        expect(RemoteData.getData(model.projectDetail)).toEqual(
          Option.some(launchDetails),
        )
      }),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: secondPage,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loaded(launch.id, secondPage),
        )
      }),
    )
  })

  test('a page that arrives after moving on to another page is ignored', () => {
    const backOnFirstPage = load(
      load(loadedLaunch, launch.id, { search: '', page: 2 }).model,
      launch.id,
      { search: '', page: 1 },
    ).model
    story(
      update,
      given(backOnFirstPage),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: secondPage,
        }),
      ),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          search: '',
          page: 2,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(backOnFirstPage)
      }),
    )
  })

  test('a page that fails to load says so, and retrying asks for that page', () => {
    story(
      update,
      given(load(loadedLaunch, launch.id, { search: '', page: 2 }).model),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          search: '',
          page: 2,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.failed(launch.id, ApiError.NetworkError()),
        )
        expect(
          commandsOf(update(model, Message.ClickedRetryFetchProject())),
        ).toEqual([
          {
            name: FetchProject.name,
            args: { projectId: launch.id, search: '', page: 2 },
          },
          {
            name: WaitBeforeProjectLoadingNotice.name,
            args: { projectId: launch.id },
          },
        ])
      }),
    )
  })

  test('typing does not search until the User submits', () => {
    const typed = update(loadedLaunch, Message.UpdatedSearch({ value: 'log ' }))
    expect(commandsOf(typed)).toEqual([])
    expect(typed.model.search).toBe('')
    story(
      update,
      given(loadedLaunch),
      message(Message.UpdatedSearch({ value: 'log ' })),
      expectNoOutMessage(),
      message(Message.SubmittedSearch()),
      expectOutMessage(
        OutMessage.ChangedSearch({ projectId: launch.id, search: 'log' }),
      ),
    )
  })

  test('submitting an emptied box clears the search', () => {
    story(
      update,
      given({ ...loadedLaunch, search: 'log', searchText: '' }),
      message(Message.SubmittedSearch()),
      expectOutMessage(
        OutMessage.ChangedSearch({ projectId: launch.id, search: '' }),
      ),
    )
  })

  test('text that comes down to the same search is not searched again', () => {
    story(
      update,
      given({ ...loadedLaunch, searchText: '  ' }),
      message(Message.SubmittedSearch()),
      expectNoOutMessage(),
    )
  })

  test('the box keeps text typed while the link catches up', () => {
    const load_ = load(
      { ...loadedLaunch, search: 'log', searchText: 'login' },
      launch.id,
      { search: 'log', page: 1 },
    )
    expect(load_.model.searchText).toBe('login')
    expect(commandsOf(load_)).toEqual([
      {
        name: FetchProject.name,
        args: { projectId: launch.id, search: 'log', page: 1 },
      },
    ])
  })

  test('the box follows a link to another search or Project', () => {
    const searching = { ...loadedLaunch, search: 'log', searchText: 'log' }
    const boxAfter = (projectId: string, search: string) =>
      load(searching, projectId, { search, page: 1 }).model.searchText
    expect(boxAfter(launch.id, 'docs')).toBe('docs')
    expect(boxAfter(launch.id, '')).toBe('')
    expect(boxAfter('another-project', '')).toBe('')
  })

  test('an older search that arrives late is ignored', () => {
    const searchingLogin = load(loadedLaunch, launch.id, {
      search: 'login',
      page: 1,
    }).model
    story(
      update,
      given(searchingLogin),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: ProjectDetails.make({
            ...launchDetails,
            search: 'log',
          }),
        }),
      ),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          search: 'log',
          page: 1,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(searchingLogin)
      }),
    )
  })
})
