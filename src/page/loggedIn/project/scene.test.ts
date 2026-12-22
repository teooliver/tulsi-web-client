import { Submodel } from 'foldkit'
import { Html } from 'foldkit/html'
import {
  Command,
  all,
  click,
  expect,
  expectAll,
  given,
  inside,
  role,
  scene,
  text,
} from 'foldkit/scene'
import { describe, test } from 'vitest'

import { ApiError } from '../../../api/client'
import {
  buildSidebarOnLaunch,
  launch,
  roadmap,
  writeSpecOnLaunch,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { FetchProject, WaitBeforeProjectLoadingNotice } from './command'
import { Message } from './message'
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

const withProjectDetail = (projectDetail: ProjectDetail): Model => ({
  projectDetail,
})

const launchWith = (tasks: ProjectDetails['tasks']) =>
  withProjectDetail(
    RemoteData.loaded(
      launch.id,
      ProjectDetails.make({ project: launch, tasks }),
    ),
  )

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
            tasks: [writeSpecOnLaunch],
          }),
        }),
      ),
      expect(role('heading', { name: 'Launch', level: 1 })).toExist(),
    )
  })
})
