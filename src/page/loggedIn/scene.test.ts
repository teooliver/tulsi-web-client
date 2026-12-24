import { Option } from 'effect'
import { AsyncData } from 'foldkit'
import {
  Command,
  Mount,
  click,
  expect,
  given,
  inside,
  label,
  role,
  scene,
  submit,
  text,
  type,
} from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../api/client'
import { ALL_TASKS } from '../../domain/shownTasks'
import { AppRoute } from '../../route'
import {
  ada,
  adaSession,
  launch,
  roadmap,
  toDo,
  writeSpec,
  writeSpecOnLaunch,
} from '../../testing/fixture'
import * as RemoteData from '../../ui/remoteData'
import {
  FetchBoards,
  FetchProjects,
  NavigateToBoard,
  WaitBeforeBoardsLoadingNotice,
  WaitBeforeProjectsLoadingNotice,
} from './command'
import * as EditProject from './editProject'
import { CheckTasks, DeleteProject, UpdateProject } from './editProject/command'
import { Message } from './message'
import { type BoardList, type Model, type ProjectList, init } from './model'
import * as NewBoard from './newBoard'
import { CreateBoard } from './newBoard/command'
import * as NewProject from './newProject'
import { CreateProject } from './newProject/command'
import * as ProjectPage from './project'
import * as TaskPage from './task'
import { changeRoute, update } from './update'
import { view } from './view'

const onBoards = (boardList: BoardList) =>
  modifyFields(init(AppRoute.Boards(), adaSession), {
    boardList: () => boardList,
  })

describe('boards page', () => {
  test('the sidebar marks Boards as the current page', () => {
    scene(
      { update, view },
      given(onBoards(RemoteData.unkeyed(AsyncData.Loading()))),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: 'Home' })).not.toHaveAttr('aria-current'),
    )
  })

  test('says nothing while the Boards load quickly', () => {
    scene(
      { update, view },
      given(onBoards(RemoteData.unkeyed(AsyncData.Loading()))),
      expect(text('Loading Boards…')).not.toExist(),
    )
  })

  test('says the Boards are loading once they take long enough', () => {
    scene(
      { update, view },
      given(
        onBoards(
          RemoteData.showLoadingNotice(RemoteData.unkeyed(AsyncData.Loading())),
        ),
      ),
      expect(text('Loading Boards…')).toExist(),
    )
  })

  test('keeps the shown Boards while they refresh', () => {
    scene(
      { update, view },
      given(
        onBoards(RemoteData.unkeyed(AsyncData.Refreshing({ data: [roadmap] }))),
      ),
      expect(role('link', { name: /Roadmap/ })).toExist(),
      expect(text('Loading Boards…')).not.toExist(),
    )
  })

  test('lists each Board with its description', () => {
    scene(
      { update, view },
      given(
        onBoards(RemoteData.unkeyed(AsyncData.Success({ data: [roadmap] }))),
      ),
      expect(role('link', { name: /Roadmap/ })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}`,
      ),
      expect(text('What we are building next')).toExist(),
    )
  })

  test('says so when there are no Boards', () => {
    scene(
      { update, view },
      given(onBoards(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      expect(text('You have no Boards yet.')).toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        onBoards(
          RemoteData.unkeyed(
            AsyncData.Failure({ error: ApiError.ServerError() }),
          ),
        ),
      ),
      expect(role('alert')).toContainText('The Boards could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      expect(text('Loading Boards…')).not.toExist(),
      Command.resolve(
        WaitBeforeBoardsLoadingNotice,
        Message.CompletedWaitBeforeBoardsLoadingNotice(),
      ),
      expect(text('Loading Boards…')).toExist(),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boards: [roadmap] }),
      ),
      expect(role('heading', { name: 'Roadmap' })).toExist(),
    )
  })
})

describe('new Board', () => {
  test('creates a Board from the Boards page and lists it', () => {
    scene(
      { update, view },
      given(onBoards(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      click(role('button', { name: 'New Board' })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      expect(role('dialog', { name: 'New Board' })).toExist(),
      expect(role('button', { name: 'Create Board' })).toBeDisabled(),
      type(label('Name'), 'Roadmap'),
      type(label('Description'), 'What we are building next'),
      submit(role('form')),
      Command.expectExact(CreateBoard),
      Command.resolve(
        CreateBoard,
        NewBoard.Message.SucceededCreateBoard({ board: roadmap }),
      ),
      expect(role('dialog', { name: 'New Board' })).not.toExist(),
      Mount.expectEnded(Dialog.AcquireResources),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      expect(role('heading', { name: 'Roadmap' })).toExist(),
    )
  })

  test('shows why a Board could not be created', () => {
    scene(
      { update, view },
      given(onBoards(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      click(role('button', { name: 'New Board' })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      type(label('Name'), 'Roadmap'),
      submit(role('form')),
      Command.resolve(
        CreateBoard,
        NewBoard.Message.FailedCreateBoard({
          error: ApiError.BadRequest({ message: 'Name is too long' }),
        }),
      ),
      inside(
        role('dialog'),
        expect(role('alert')).toHaveText('Name is too long'),
      ),
    )
  })
})

const onProjects = (projectList: ProjectList) =>
  modifyFields(init(AppRoute.Projects(), adaSession), {
    projectList: () => projectList,
  })

describe('projects page', () => {
  test('the sidebar marks Projects as the current page', () => {
    scene(
      { update, view },
      given(onProjects(RemoteData.unkeyed(AsyncData.Loading()))),
      expect(role('link', { name: 'Projects' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: 'Boards' })).not.toHaveAttr('aria-current'),
      expect(text('Loading Projects…')).not.toExist(),
    )
  })

  test('lists each Project with its description', () => {
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      inside(
        role('list', { name: 'Projects' }),
        expect(role('heading', { name: 'Launch' })).toExist(),
      ),
      expect(text('Everything for the first release')).toExist(),
    )
  })

  test('links each Project to its own page', () => {
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      expect(role('link', { name: 'Launch' })).toHaveAttr(
        'href',
        `/projects/${launch.id}`,
      ),
    )
  })

  test('a Project page keeps Projects marked in the sidebar and shows its Tasks', () => {
    scene(
      { update, view },
      given(
        modifyFields(
          init(
            AppRoute.Project({ projectId: launch.id, ...ALL_TASKS }),
            adaSession,
          ),
          {
            projectPage: () => ({
              shownTasks: ALL_TASKS,
              searchText: '',
              boardChoices: RemoteData.idle(),
              projectDetail: RemoteData.loaded(
                launch.id,
                ProjectPage.ProjectDetails.make({
                  project: launch,
                  shownTasks: ALL_TASKS,
                  tasks: [writeSpecOnLaunch],
                  totalTasks: 1,
                }),
              ),
            }),
          },
        ),
      ),
      expect(role('link', { name: 'Projects' })).toHaveAttr(
        'aria-current',
        'true',
      ),
      expect(role('heading', { name: 'Launch', level: 1 })).toExist(),
      expect(role('link', { name: 'LNCH-1' })).toHaveAttr(
        'href',
        '/tasks/LNCH-1',
      ),
    )
  })

  test('says so when there are no Projects', () => {
    scene(
      { update, view },
      given(onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      expect(text('You have no Projects yet.')).toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        onProjects(
          RemoteData.unkeyed(
            AsyncData.Failure({ error: ApiError.ServerError() }),
          ),
        ),
      ),
      expect(role('alert')).toContainText('The Projects could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [launch] }),
      ),
      Command.resolve(
        WaitBeforeProjectsLoadingNotice,
        Message.CompletedWaitBeforeProjectsLoadingNotice(),
      ),
      expect(text('Loading Projects…')).not.toExist(),
      expect(role('heading', { name: 'Launch' })).toExist(),
    )
  })
})

describe('new Project', () => {
  test('creates a Project from the Projects page and lists it', () => {
    scene(
      { update, view },
      given(onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      click(role('button', { name: 'New Project' })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      expect(role('dialog', { name: 'New Project' })).toExist(),
      expect(role('button', { name: 'Create Project' })).toBeDisabled(),
      type(label('Name'), 'Launch'),
      expect(label('Prefix')).toHaveValue('LAUN'),
      type(label('Prefix'), 'lnch'),
      expect(label('Prefix')).toHaveValue('LNCH'),
      type(label('Description'), 'Everything for the first release'),
      submit(role('form')),
      Command.expectExact(CreateProject),
      Command.resolve(
        CreateProject,
        NewProject.Message.SucceededCreateProject({ project: launch }),
      ),
      expect(role('dialog', { name: 'New Project' })).not.toExist(),
      Mount.expectEnded(Dialog.AcquireResources),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      expect(role('heading', { name: 'Launch' })).toExist(),
    )
  })

  test('says why a Prefix is taken', () => {
    scene(
      { update, view },
      given(onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      click(role('button', { name: 'New Project' })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      type(label('Name'), 'Launch'),
      submit(role('form')),
      Command.resolve(
        CreateProject,
        NewProject.Message.FailedCreateProject({
          error: ApiError.Conflict(),
        }),
      ),
      inside(
        role('dialog'),
        expect(role('alert')).toHaveText(
          'Another Project already uses the Prefix LAUN. Pick another one.',
        ),
      ),
    )
  })

  test('says why a Prefix is refused', () => {
    scene(
      { update, view },
      given(onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [] })))),
      click(role('button', { name: 'New Project' })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      type(label('Name'), 'Launch'),
      type(label('Prefix'), 'tul'),
      expect(label('Prefix')).toHaveAccessibleDescription(
        'TUL is reserved for Tickets. Pick another Prefix.',
      ),
      expect(role('button', { name: 'Create Project' })).toBeDisabled(),
      type(label('Prefix'), 'L1'),
      submit(role('form')),
      Command.resolve(
        CreateProject,
        NewProject.Message.FailedCreateProject({
          error: ApiError.BadRequest({ message: 'The request was not valid.' }),
        }),
      ),
      inside(
        role('dialog'),
        expect(role('alert')).toHaveText(
          "L1 can't be used as a Prefix. A Prefix is 2–5 capital letters or digits, starting with a letter.",
        ),
      ),
    )
  })
})

describe('edit Project', () => {
  const openedEditLaunch = [
    click(role('button', { name: 'Edit Launch' })),
    Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
    Mount.resolve(
      Dialog.AcquireResources,
      Dialog.Message.SucceededAcquireResources(),
    ),
  ] as const

  const checkedTasks = (hasTasks: boolean) =>
    Command.resolve(
      CheckTasks,
      EditProject.Message.SucceededCheckTasks({
        projectId: launch.id,
        hasTasks,
      }),
    )

  test('shows each Project with its Prefix', () => {
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      expect(text('LNCH')).toExist(),
    )
  })

  test('changes a Project and its Prefix while it has no Tasks', () => {
    const renamed = { ...launch, name: 'Launch v1', prefix: 'LV1' }
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      ...openedEditLaunch,
      expect(role('dialog', { name: 'Edit Launch' })).toExist(),
      expect(label('Name')).toHaveValue('Launch'),
      expect(label('Prefix')).toHaveAttr('data-readonly'),
      expect(label('Prefix')).toHaveAccessibleDescription(
        'Checking whether this Project has Tasks…',
      ),
      checkedTasks(false),
      expect(label('Prefix')).not.toHaveAttr('data-readonly'),
      type(label('Name'), 'Launch v1'),
      type(label('Prefix'), 'lv1'),
      submit(role('form')),
      Command.expectExact(
        UpdateProject({
          projectId: launch.id,
          name: 'Launch v1',
          prefix: 'LV1',
          description: 'Everything for the first release',
        }),
      ),
      Command.resolve(
        UpdateProject,
        EditProject.Message.SucceededUpdateProject({ project: renamed }),
      ),
      expect(role('dialog', { name: 'Edit Launch' })).not.toExist(),
      Mount.expectEnded(Dialog.AcquireResources),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      expect(role('heading', { name: 'Launch v1' })).toExist(),
      expect(text('LV1')).toExist(),
    )
  })

  test('shows the Prefix as read-only once the Project has Tasks', () => {
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      ...openedEditLaunch,
      checkedTasks(true),
      expect(label('Prefix')).toHaveAttr('data-readonly'),
      expect(label('Prefix')).toHaveAccessibleDescription(
        "This Project has Tasks, so its Prefix can't change: their Task References start with LNCH.",
      ),
    )
  })

  test('deletes a Project after asking', () => {
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      ...openedEditLaunch,
      checkedTasks(false),
      click(role('button', { name: 'Delete Project' })),
      expect(text("Delete Launch? This can't be undone.")).toExist(),
      click(role('button', { name: 'Delete Project' })),
      Command.expectExact(DeleteProject({ projectId: launch.id })),
      Command.resolve(
        DeleteProject,
        EditProject.Message.SucceededDeleteProject({ projectId: launch.id }),
      ),
      Mount.expectEnded(Dialog.AcquireResources),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      expect(text('You have no Projects yet.')).toExist(),
    )
  })

  test('explains why a Project with Tasks cannot be deleted', () => {
    scene(
      { update, view },
      given(
        onProjects(RemoteData.unkeyed(AsyncData.Success({ data: [launch] }))),
      ),
      ...openedEditLaunch,
      checkedTasks(false),
      click(role('button', { name: 'Delete Project' })),
      click(role('button', { name: 'Delete Project' })),
      Command.resolve(
        DeleteProject,
        EditProject.Message.FailedDeleteProject({
          projectId: launch.id,
          error: ApiError.Conflict(),
        }),
      ),
      inside(
        role('dialog', { name: 'Edit Launch' }),
        expect(role('alert')).toHaveText(
          "Launch still has Tasks, so it can't be deleted. Delete its Tasks first.",
        ),
        expect(role('button', { name: 'Delete Project' })).not.toExist(),
        click(role('button', { name: 'Back' })),
      ),
      expect(label('Prefix')).toHaveAttr('data-readonly'),
      expect(role('heading', { name: 'Launch' })).toExist(),
    )
  })
})

describe('board page', () => {
  test('keeps Boards marked in the sidebar', () => {
    scene(
      { update, view },
      given(
        init(
          AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
          adaSession,
        ),
      ),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'true',
      ),
    )
  })
})

describe('task', () => {
  const writeSpecDetails = TaskPage.TaskDetails.make({
    task: writeSpec,
    labels: [],
    maybeAuthor: Option.some(ada),
    maybeAssignee: Option.none(),
    maybeProject: Option.none(),
  })

  const withWriteSpecLoaded = (model: Model): Model =>
    modifyFields(model, {
      taskPage: () =>
        modifyFields(TaskPage.init(), {
          taskDetail: () =>
            RemoteData.loaded(writeSpecDetails.task.id, writeSpecDetails),
        }),
    })

  const onWriteSpecOverRoadmap = withWriteSpecLoaded(
    changeRoute(
      init(
        AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
        adaSession,
      ),
      AppRoute.BoardTask({
        boardId: roadmap.id,
        taskIdOrReference: writeSpec.id,
        layout: 'Columns',
      }),
    ).model,
  )

  test('shows a Task in a dialog over its Board, linking to its own page', () => {
    scene(
      { update, view },
      given(onWriteSpecOverRoadmap),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      expect(role('dialog', { name: 'Write the spec' })).toExist(),
      inside(
        role('dialog'),
        expect(role('heading', { name: 'Write the spec', level: 2 })).toExist(),
        expect(role('link', { name: 'LNCH-1' })).toHaveAttr(
          'href',
          '/tasks/LNCH-1',
        ),
      ),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'true',
      ),
    )
  })

  test('a Task opened from the list keeps the list behind it', () => {
    scene(
      { update, view },
      given(
        modifyFields(onWriteSpecOverRoadmap, {
          route: () =>
            AppRoute.BoardTask({
              boardId: roadmap.id,
              taskIdOrReference: writeSpec.id,
              layout: 'List',
            }),
          boardPage: boardPage =>
            modifyFields(boardPage, {
              boardDetail: () =>
                RemoteData.loaded(roadmap.id, {
                  board: roadmap,
                  boardColumns: [toDo],
                }),
            }),
        }),
      ),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      expect(role('dialog', { name: 'Write the spec' })).toExist(),
      inside(
        role('navigation', { name: 'Board layout' }),
        expect(role('link', { name: 'List' })).toHaveAttr(
          'aria-current',
          'true',
        ),
      ),
    )
  })

  test('closing the dialog goes back to the Board', () => {
    scene(
      { update, view },
      given(onWriteSpecOverRoadmap),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      click(role('button', { name: 'Close' })),
      expect(role('heading', { name: 'Write the spec' })).not.toExist(),
      Mount.expectEnded(Dialog.AcquireResources),
      Command.expectExact(Dialog.CloseDialog, NavigateToBoard),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
      Command.resolve(NavigateToBoard, Message.CompletedNavigateToBoard()),
    )
  })

  test('shows a Task on its own page', () => {
    scene(
      { update, view },
      given(
        withWriteSpecLoaded(
          init(AppRoute.Task({ taskIdOrReference: writeSpec.id }), adaSession),
        ),
      ),
      expect(role('heading', { name: 'Write the spec', level: 1 })).toExist(),
      expect(text('LNCH-1')).toExist(),
      expect(text('Agree on scope before building')).toExist(),
    )
  })
})
