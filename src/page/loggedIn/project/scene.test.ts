import { AsyncData, Submodel } from 'foldkit'
import { Html } from 'foldkit/html'
import {
  Command,
  all,
  change,
  click,
  expect,
  expectAll,
  expectNoOutMessage,
  expectOutMessage,
  given,
  inside,
  label,
  role,
  scene,
  selector,
  submit,
  text,
  type,
} from 'foldkit/scene'
import { describe, test } from 'vitest'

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
import { type Model, type ProjectDetail, ProjectDetails } from './model'
import { update as projectUpdate } from './update'
import { view as projectView } from './view'

const update = (model: Model, message: Message) => projectUpdate(model, message)

const view = Submodel.defineView<Model, Message>((model, h): Html =>
  h.submodel({
    slotId: 'project',
    model,
    view: projectView,
    toParentMessage: message => message,
  }),
)

const boardChoices: Model['boardChoices'] = RemoteData.unkeyed(
  AsyncData.Success({
    data: [
      { board: roadmap, columns: [toDo.column, done.column] },
      { board: bugs, columns: [bugsDone] },
    ],
  }),
)

const withProjectDetail = (projectDetail: ProjectDetail): Model => ({
  shownTasks: ALL_TASKS,
  searchText: '',
  projectDetail,
  boardChoices,
})

const launchWith = (tasks: ProjectDetails['tasks']) =>
  withProjectDetail(
    RemoteData.loaded(
      launch.id,
      ProjectDetails.make({
        project: launch,
        shownTasks: ALL_TASKS,
        tasks,
        totalTasks: tasks.length,
      }),
    ),
  )

const onPage = (
  page: number,
  tasks: ProjectDetails['tasks'],
  totalTasks: number,
  shown: Partial<ShownTasks> = {},
): Model => {
  const shownTasks = { ...ALL_TASKS, ...shown, page }
  return {
    shownTasks,
    searchText: shownTasks.search,
    projectDetail: RemoteData.loaded(
      launch.id,
      ProjectDetails.make({ project: launch, shownTasks, tasks, totalTasks }),
    ),
    boardChoices,
  }
}

const pager = role('navigation', { name: 'Pages of Tasks' })

describe('project page', () => {
  test('shows the Project and a table of its Tasks with where each one is', () => {
    scene(
      { update, view },
      given(launchWith([writeSpecOnLaunch, buildSidebarOnLaunch])),
      expect(role('heading', { name: 'Launch', level: 1 })).toExist(),
      expect(text('LNCH')).toExist(),
      expect(text('Everything for the first release')).toExist(),
      inside(
        role('table', { name: 'Tasks' }),
        expectAll(all.role('columnheader')).toHaveCount(4),
        expectAll(all.role('row')).toHaveCount(3),
      ),
      inside(
        role('row', { name: /LNCH-1/ }),
        expect(role('cell', { name: 'Write the spec' })).toExist(),
        expect(role('cell', { name: 'Roadmap' })).toExist(),
        expect(role('cell', { name: 'To do' })).toExist(),
      ),
      expect(role('link', { name: 'LNCH-1' })).toHaveAttr(
        'href',
        '/tasks/LNCH-1',
      ),
      expect(role('link', { name: 'LNCH-2' })).toHaveAttr(
        'href',
        '/tasks/LNCH-2',
      ),
      expect(role('link', { name: 'Roadmap' })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}`,
      ),
    )
  })

  test('says so when a Task is in no Column, instead of leaving cells empty', () => {
    scene(
      { update, view },
      given(launchWith([buildSidebarOnLaunch])),
      inside(
        role('row', { name: /LNCH-2/ }),
        expect(role('cell', { name: 'Not on a Board' })).toExist(),
        expectAll(all.role('cell')).toHaveCount(3),
        expectAll(all.role('link')).toHaveCount(1),
      ),
    )
  })

  test('treats a Task whose Board and Column are left out as in no Column', () => {
    const {
      board_id: _boardId,
      board_name: _boardName,
      column_name: _columnName,
      ...withoutPlacement
    } = writeSpecOnLaunch
    scene(
      { update, view },
      given(launchWith([withoutPlacement])),
      expect(role('cell', { name: 'Not on a Board' })).toExist(),
    )
  })

  test('says so when the Project has no Tasks', () => {
    scene(
      { update, view },
      given(launchWith([])),
      expect(role('heading', { name: 'Launch', level: 1 })).toExist(),
      expect(text('This Project has no Tasks yet.')).toExist(),
      expect(role('table')).not.toExist(),
    )
  })

  test('says so when the Project does not exist', () => {
    scene(
      { update, view },
      given(
        withProjectDetail(RemoteData.failed(launch.id, ApiError.NotFound())),
      ),
      expect(text('This Project does not exist.')).toExist(),
      expect(role('button', { name: 'Try again' })).not.toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        withProjectDetail(
          RemoteData.failed(launch.id, ApiError.NetworkError()),
        ),
      ),
      expect(role('alert')).toContainText('The Project could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      expect(text('Loading Project…')).not.toExist(),
      Command.resolve(
        WaitBeforeProjectLoadingNotice,
        Message.CompletedWaitBeforeProjectLoadingNotice({
          projectId: launch.id,
        }),
      ),
      expect(text('Loading Project…')).toExist(),
      Command.resolve(
        FetchProject,
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: ProjectDetails.make({
            project: launch,
            shownTasks: ALL_TASKS,
            tasks: [writeSpecOnLaunch],
            totalTasks: 1,
          }),
        }),
      ),
      expect(role('heading', { name: 'Launch', level: 1 })).toExist(),
    )
  })

  test('links to the pages before and after', () => {
    scene(
      { update, view },
      given(onPage(2, [writeSpecOnLaunch], 50)),
      inside(
        pager,
        expect(text('Page 2 of 3')).toExist(),
        expect(role('link', { name: 'Previous' })).toHaveAttr(
          'href',
          `/projects/${launch.id}`,
        ),
        expect(role('link', { name: 'Next' })).toHaveAttr(
          'href',
          `/projects/${launch.id}?page=3`,
        ),
      ),
    )
  })

  test('links nowhere past the first and last page', () => {
    scene(
      { update, view },
      given(onPage(1, [writeSpecOnLaunch], 21)),
      expect(role('link', { name: 'Previous' })).not.toExist(),
      expect(role('link', { name: 'Next' })).toExist(),
    )
    scene(
      { update, view },
      given(onPage(2, [writeSpecOnLaunch], 21)),
      expect(role('link', { name: 'Previous' })).toExist(),
      expect(role('link', { name: 'Next' })).not.toExist(),
    )
  })

  test('shows no page controls when every Task fits on one page', () => {
    scene(
      { update, view },
      given(onPage(1, [writeSpecOnLaunch], 20)),
      expect(pager).not.toExist(),
    )
  })

  test('a page past the end says so and links back to the last page', () => {
    scene(
      { update, view },
      given(onPage(9, [], 50)),
      expect(text('There are no Tasks on this page.')).toExist(),
      expect(role('link', { name: 'Previous' })).toHaveAttr(
        'href',
        `/projects/${launch.id}?page=3`,
      ),
      expect(role('link', { name: 'Next' })).not.toExist(),
    )
  })

  const searchBox = role('searchbox', { name: 'Search Tasks' })

  test('the search box searches when submitted, not while typing', () => {
    scene(
      { update, view },
      given(onPage(1, [writeSpecOnLaunch], 1)),
      type(searchBox, 'spec'),
      expect(searchBox).toHaveValue('spec'),
      expectNoOutMessage(),
      submit(role('form')),
      expectOutMessage(
        OutMessage.ChangedShownTasks({
          projectId: launch.id,
          shownTasks: { ...ALL_TASKS, search: 'spec' },
        }),
      ),
    )
  })

  test('shows the search it found Tasks for, and keeps it between pages', () => {
    scene(
      { update, view },
      given(onPage(1, [writeSpecOnLaunch], 21, { search: 'the spec' })),
      expect(searchBox).toHaveValue('the spec'),
      expect(role('link', { name: 'Next' })).toHaveAttr(
        'href',
        `/projects/${launch.id}?q=the+spec&page=2`,
      ),
    )
  })

  test('says so when no Task matches, and keeps the search box', () => {
    scene(
      { update, view },
      given(onPage(1, [], 0, { search: 'login' })),
      expect(text("No Tasks match 'login'.")).toExist(),
      expect(role('table')).not.toExist(),
      expect(searchBox).toHaveValue('login'),
    )
  })

  test('has no search box in a Project without Tasks', () => {
    scene(
      { update, view },
      given(onPage(1, [], 0)),
      expect(searchBox).not.toExist(),
    )
  })

  const boardSelect = label('Board')
  const columnSelect = label('Column')
  const onRoadmap = { boardId: roadmap.id }

  test('starts at all Boards and Columns, with the Columns grouped by Board', () => {
    scene(
      { update, view },
      given(onPage(1, [writeSpecOnLaunch], 1)),
      expect(boardSelect).toHaveValue(''),
      expect(role('option', { name: 'All Boards' })).toExist(),
      inside(
        columnSelect,
        expect(role('option', { name: 'All Columns' })).toExist(),
        expectAll(all.role('option')).toHaveCount(4),
        inside(
          selector('optgroup[label="Bugs"]'),
          expectAll(all.role('option')).toHaveCount(1),
        ),
      ),
    )
  })

  test('picking a Board asks for its Tasks and offers only its Columns', () => {
    scene(
      { update, view },
      given(onPage(3, [writeSpecOnLaunch], 50)),
      change(boardSelect, roadmap.id),
      expectOutMessage(
        OutMessage.ChangedShownTasks({
          projectId: launch.id,
          shownTasks: { ...ALL_TASKS, ...onRoadmap },
        }),
      ),
      expect(boardSelect).toHaveValue(roadmap.id),
      inside(
        columnSelect,
        expectAll(all.role('option')).toHaveCount(3),
        expect(selector('optgroup')).not.toExist(),
      ),
    )
  })

  test('picking a Column asks for its Tasks', () => {
    scene(
      { update, view },
      given(onPage(1, [writeSpecOnLaunch], 1, onRoadmap)),
      change(columnSelect, done.column.id),
      expectOutMessage(
        OutMessage.ChangedShownTasks({
          projectId: launch.id,
          shownTasks: {
            ...ALL_TASKS,
            ...onRoadmap,
            columnId: done.column.id,
          },
        }),
      ),
    )
  })

  test('the page links keep the Board, Column and search', () => {
    scene(
      { update, view },
      given(
        onPage(1, [writeSpecOnLaunch], 21, {
          ...onRoadmap,
          columnId: toDo.column.id,
          search: 'spec',
        }),
      ),
      expect(role('link', { name: 'Next' })).toHaveAttr(
        'href',
        `/projects/${launch.id}?q=spec&board=${roadmap.id}&column=${toDo.column.id}&page=2`,
      ),
    )
  })

  test('says where no Task matches, and the selects can be cleared', () => {
    scene(
      { update, view },
      given(onPage(1, [], 0, onRoadmap)),
      expect(text('This Project has no Tasks on this Board.')).toExist(),
      change(boardSelect, ''),
      expectOutMessage(
        OutMessage.ChangedShownTasks({
          projectId: launch.id,
          shownTasks: ALL_TASKS,
        }),
      ),
      expect(boardSelect).toExist(),
    )
    scene(
      { update, view },
      given(
        onPage(1, [], 0, {
          ...onRoadmap,
          columnId: done.column.id,
          search: 'login',
        }),
      ),
      expect(text("No Tasks in this Column match 'login'.")).toExist(),
      expect(columnSelect).toHaveValue(done.column.id),
    )
  })

  test('says so when the picked Board or Column is not among the choices', () => {
    scene(
      { update, view },
      given(onPage(1, [], 0, { ...onRoadmap, columnId: bugsDone.id })),
      inside(
        columnSelect,
        expect(role('option', { name: 'Unknown Column' })).toExist(),
      ),
    )
  })

  test('the Tasks, search and picked Board stay when the Boards fail to load', () => {
    scene(
      { update, view },
      given({
        ...onPage(1, [writeSpecOnLaunch], 1, onRoadmap),
        boardChoices: RemoteData.unkeyed(
          AsyncData.Failure({ error: ApiError.NetworkError() }),
        ),
      }),
      expect(role('alert')).toContainText(
        'The Boards and Columns to pick from could not be loaded.',
      ),
      expect(role('table')).toExist(),
      expect(searchBox).toExist(),
      expect(boardSelect).toHaveValue(roadmap.id),
      expect(role('option', { name: 'Picked Board' })).toExist(),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({
          boardsWithColumns: [{ board: roadmap, columns: [toDo.column] }],
        }),
      ),
      expect(role('option', { name: 'Roadmap' })).toExist(),
      expect(role('alert')).not.toExist(),
    )
  })

  test('has no selects in a Project without Tasks', () => {
    scene(
      { update, view },
      given(onPage(1, [], 0)),
      expect(boardSelect).not.toExist(),
      expect(columnSelect).not.toExist(),
    )
  })
})
