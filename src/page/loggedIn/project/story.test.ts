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
import { ALL_TASKS, type ShownTasks } from '../../../domain/shownTasks'
import {
  bugs,
  bugsDone,
  buildSidebarOnLaunch,
  done,
  launch,
  roadmap,
  toDo,
  writeSpecOnLaunch,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import {
  FetchBoards,
  FetchProject,
  WaitBeforeProjectLoadingNotice,
} from './command'
import { Message, OutMessage } from './message'
import { type Model, ProjectDetails, init } from './model'
import { load, loadBoards, update as projectUpdate } from './update'

const update = (model: Model, message: Message) => projectUpdate(model, message)

const boardsWithColumns = [
  { board: roadmap, columns: [toDo.column, done.column] },
  { board: bugs, columns: [bugsDone] },
]

const launchDetails = ProjectDetails.make({
  project: launch,
  shownTasks: ALL_TASKS,
  tasks: [writeSpecOnLaunch],
  totalTasks: 21,
})

const commandsOf = ({ commands = [] }: ReturnType<typeof update>) =>
  commands.map(({ name, args }) => ({ name, args }))

const loadingLaunch = load(init(), launch.id, ALL_TASKS).model

const secondPage = ProjectDetails.make({
  project: launch,
  shownTasks: { ...ALL_TASKS, page: 2 },
  tasks: [buildSidebarOnLaunch],
  totalTasks: 21,
})

const loadedLaunch: Model = {
  shownTasks: ALL_TASKS,
  searchText: '',
  projectDetail: RemoteData.loaded(launch.id, launchDetails),
  boardChoices: RemoteData.unkeyed(
    AsyncData.Success({ data: boardsWithColumns }),
  ),
}

/** Launch, loaded with the Tasks that `shown` names. */
const showing = (shown: Partial<ShownTasks>): Model => {
  const shownTasks = { ...ALL_TASKS, ...shown }
  return {
    ...loadedLaunch,
    shownTasks,
    searchText: shownTasks.search,
    projectDetail: RemoteData.loaded(
      launch.id,
      ProjectDetails.make({ ...launchDetails, shownTasks }),
    ),
  }
}

/** Asks for the link to show the Tasks that `shown` names. */
const changedTo = (shown: Partial<ShownTasks>) =>
  OutMessage.ChangedShownTasks({
    projectId: launch.id,
    shownTasks: { ...ALL_TASKS, ...shown },
  })

describe('project page', () => {
  test('loading a Project fetches it with its Tasks', () => {
    const load_ = load(init(), launch.id, ALL_TASKS)
    expect(load_.model.projectDetail).toEqual(RemoteData.loading(launch.id))
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
      WaitBeforeProjectLoadingNotice.name,
    ])
  })

  test('loading the shown Project again keeps it while it refreshes', () => {
    const load_ = load(loadedLaunch, launch.id, ALL_TASKS)
    expect(load_.model.projectDetail.data).toEqual(
      AsyncData.Refreshing({ data: launchDetails }),
    )
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
    ])
  })

  test('loading another Project drops the shown one', () => {
    const load_ = load(loadedLaunch, 'another-project', ALL_TASKS)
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
      given(load(init(), 'another-project', ALL_TASKS).model),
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
          shownTasks: ALL_TASKS,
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
    const load_ = load(loadedLaunch, launch.id, { ...ALL_TASKS, page: 2 })
    expect(commandsOf(load_)).toEqual([
      {
        name: FetchProject.name,
        args: { projectId: launch.id, shownTasks: { ...ALL_TASKS, page: 2 } },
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
      load(loadedLaunch, launch.id, { ...ALL_TASKS, page: 2 }).model,
      launch.id,
      ALL_TASKS,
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
          shownTasks: { ...ALL_TASKS, page: 2 },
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
      given(load(loadedLaunch, launch.id, { ...ALL_TASKS, page: 2 }).model),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          shownTasks: { ...ALL_TASKS, page: 2 },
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
            args: {
              projectId: launch.id,
              shownTasks: { ...ALL_TASKS, page: 2 },
            },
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
    expect(typed.model.shownTasks.search).toBe('')
    story(
      update,
      given(loadedLaunch),
      message(Message.UpdatedSearch({ value: 'log ' })),
      expectNoOutMessage(),
      message(Message.SubmittedSearch()),
      expectOutMessage(changedTo({ search: 'log' })),
    )
  })

  test('submitting an emptied box clears the search', () => {
    story(
      update,
      given({ ...showing({ search: 'log' }), searchText: '' }),
      message(Message.SubmittedSearch()),
      expectOutMessage(changedTo({})),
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
      { ...showing({ search: 'log' }), searchText: 'login' },
      launch.id,
      { ...ALL_TASKS, search: 'log' },
    )
    expect(load_.model.searchText).toBe('login')
    expect(commandsOf(load_)).toEqual([
      {
        name: FetchProject.name,
        args: {
          projectId: launch.id,
          shownTasks: { ...ALL_TASKS, search: 'log' },
        },
      },
    ])
  })

  test('the box follows a link to another search or Project', () => {
    const searching = { ...showing({ search: 'log' }), searchText: 'log' }
    const boxAfter = (projectId: string, search: string) =>
      load(searching, projectId, { ...ALL_TASKS, search }).model.searchText
    expect(boxAfter(launch.id, 'docs')).toBe('docs')
    expect(boxAfter(launch.id, '')).toBe('')
    expect(boxAfter('another-project', '')).toBe('')
  })

  test('an older search that arrives late is ignored', () => {
    const searchingLogin = load(loadedLaunch, launch.id, {
      ...ALL_TASKS,
      search: 'login',
    }).model
    story(
      update,
      given(searchingLogin),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: ProjectDetails.make({
            ...launchDetails,
            shownTasks: { ...ALL_TASKS, search: 'log' },
          }),
        }),
      ),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          shownTasks: { ...ALL_TASKS, search: 'log' },
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(searchingLogin)
      }),
    )
  })
})

describe('narrowing by Board and Column', () => {
  const selectBoard = (boardId: string) =>
    message(Message.SelectedBoard({ boardId }))
  const selectColumn = (columnId: string) =>
    message(Message.SelectedColumn({ columnId }))

  test('picking a Board goes to its first page and keeps the search', () => {
    story(
      update,
      given(showing({ search: 'log', page: 3 })),
      selectBoard(roadmap.id),
      expectOutMessage(changedTo({ search: 'log', boardId: roadmap.id })),
    )
  })

  test('picking a Column goes to its first page and keeps the Board', () => {
    story(
      update,
      given(showing({ search: 'log', boardId: roadmap.id, page: 3 })),
      selectColumn(done.column.id),
      expectOutMessage(
        changedTo({
          search: 'log',
          boardId: roadmap.id,
          columnId: done.column.id,
        }),
      ),
    )
  })

  test('a new search keeps the Board and Column', () => {
    const place = { boardId: roadmap.id, columnId: done.column.id }
    story(
      update,
      given(showing({ ...place, page: 2 })),
      message(Message.UpdatedSearch({ value: 'log' })),
      message(Message.SubmittedSearch()),
      expectOutMessage(changedTo({ ...place, search: 'log' })),
    )
  })

  test('picking a Board keeps a Column on it and clears any other', () => {
    const inBugsDone = showing({ columnId: bugsDone.id })
    story(
      update,
      given(inBugsDone),
      selectBoard(bugs.id),
      expectOutMessage(changedTo({ boardId: bugs.id, columnId: bugsDone.id })),
    )
    story(
      update,
      given(inBugsDone),
      selectBoard(roadmap.id),
      expectOutMessage(changedTo({ boardId: roadmap.id })),
    )
  })

  test('going back to all Boards keeps the Column', () => {
    story(
      update,
      given(showing({ boardId: bugs.id, columnId: bugsDone.id })),
      selectBoard(''),
      expectOutMessage(changedTo({ columnId: bugsDone.id })),
    )
  })

  test('picking what is already picked does nothing, even on a later page', () => {
    story(
      update,
      given(showing({ boardId: roadmap.id, page: 2 })),
      selectBoard(roadmap.id),
      expectNoOutMessage(),
    )
  })

  test('text typed but not searched stays in the box after a choice', () => {
    const typed = { ...loadedLaunch, searchText: 'log' }
    const picked = update(typed, Message.SelectedBoard({ boardId: bugs.id }))
    const linked = load(picked.model, launch.id, picked.model.shownTasks)
    expect(linked.model.searchText).toBe('log')
    expect(linked.model.shownTasks.search).toBe('')
  })

  test('Tasks of an earlier choice that arrive late are ignored', () => {
    const onBugs = load(loadedLaunch, launch.id, {
      ...ALL_TASKS,
      boardId: bugs.id,
    }).model
    const shownTasks = { ...ALL_TASKS, boardId: roadmap.id }
    story(
      update,
      given(onBugs),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: ProjectDetails.make({ ...launchDetails, shownTasks }),
        }),
      ),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          shownTasks,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(onBugs)
      }),
    )
  })

  test('Boards that fail to load leave the Project alone and can be retried', () => {
    story(
      update,
      given(
        loadBoards({ ...loadedLaunch, boardChoices: RemoteData.idle() }).model,
      ),
      message(Message.FailedFetchBoards({ error: ApiError.NetworkError() })),
      model(model => {
        expect(AsyncData.isFailure(model.boardChoices.data)).toBe(true)
        expect(model.projectDetail).toEqual(loadedLaunch.projectDetail)
      }),
      message(Message.ClickedRetryFetchBoards()),
      Command.expectExact(FetchBoards),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boardsWithColumns }),
      ),
      model(model => {
        expect(model.boardChoices).toEqual(loadedLaunch.boardChoices)
      }),
    )
  })
})
