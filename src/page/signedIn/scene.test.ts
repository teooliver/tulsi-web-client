import { Option } from 'effect'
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
import { AppRoute } from '../../route'
import {
  ada,
  adaSession,
  launch,
  roadmap,
  writeSpec,
} from '../../testing/fixture'
import * as RemoteData from '../../ui/remoteData'
import { FetchBoards, FetchProjects, NavigateToBoard } from './command'
import { Message } from './message'
import { BoardList, type Model, ProjectList, init } from './model'
import * as NewBoard from './newBoard'
import { CreateBoard } from './newBoard/command'
import * as NewProject from './newProject'
import { CreateProject } from './newProject/command'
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
      given(onBoards(BoardList.Loading())),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: 'Home' })).not.toHaveAttr('aria-current'),
      expect(text('Loading Boards…')).toExist(),
    )
  })

  test('lists each Board with its description', () => {
    scene(
      { update, view },
      given(onBoards(BoardList.Success({ data: [roadmap] }))),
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
      given(onBoards(BoardList.Success({ data: [] }))),
      expect(text('You have no Boards yet.')).toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(onBoards(BoardList.Failure({ error: ApiError.ServerError() }))),
      expect(role('alert')).toContainText('The Boards could not be loaded.'),
      click(role('button', { name: 'Try again' })),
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
      given(onBoards(BoardList.Success({ data: [] }))),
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
      given(onBoards(BoardList.Success({ data: [] }))),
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
      given(onProjects(ProjectList.Loading())),
      expect(role('link', { name: 'Projects' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: 'Boards' })).not.toHaveAttr('aria-current'),
      expect(text('Loading Projects…')).toExist(),
    )
  })

  test('lists each Project with its description', () => {
    scene(
      { update, view },
      given(onProjects(ProjectList.Success({ data: [launch] }))),
      inside(
        role('list', { name: 'Projects' }),
        expect(role('heading', { name: 'Launch' })).toExist(),
      ),
      expect(text('Everything for the first release')).toExist(),
    )
  })

  test('says so when there are no Projects', () => {
    scene(
      { update, view },
      given(onProjects(ProjectList.Success({ data: [] }))),
      expect(text('You have no Projects yet.')).toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(onProjects(ProjectList.Failure({ error: ApiError.ServerError() }))),
      expect(role('alert')).toContainText('The Projects could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [launch] }),
      ),
      expect(role('heading', { name: 'Launch' })).toExist(),
    )
  })
})

describe('new Project', () => {
  test('creates a Project from the Projects page and lists it', () => {
    scene(
      { update, view },
      given(onProjects(ProjectList.Success({ data: [] }))),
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
      given(onProjects(ProjectList.Success({ data: [] }))),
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
      given(onProjects(ProjectList.Success({ data: [] }))),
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

describe('board page', () => {
  test('keeps Boards marked in the sidebar', () => {
    scene(
      { update, view },
      given(init(AppRoute.Board({ boardId: roadmap.id }), adaSession)),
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
      init(AppRoute.Board({ boardId: roadmap.id }), adaSession),
      AppRoute.BoardTask({
        boardId: roadmap.id,
        taskIdOrReference: writeSpec.id,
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
