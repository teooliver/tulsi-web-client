import { Option } from 'effect'
import { Submodel } from 'foldkit'
import { Html } from 'foldkit/html'
import {
  Command,
  Mount,
  all,
  click,
  expect,
  expectAll,
  given,
  inside,
  role,
  scene,
  selector,
  text,
} from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { Dialog, Menu } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import {
  ada,
  assignedWriteSpec,
  buildSidebar,
  grace,
  historyEvent,
  inProgress,
  launch,
  roadmapHistoryNames,
  toDo,
  urgent,
  writeSpec,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import {
  DeleteTask,
  FetchHistory,
  FetchOlderHistory,
  FetchTask,
  FocusActionsButton,
  WaitBeforeHistoryLoadingNotice,
  WaitBeforeTaskLoadingNotice,
} from './command'
import { Message } from './message'
import {
  HistoryDetail,
  type Model,
  OlderHistory,
  TaskDetail,
  TaskDetails,
  init,
} from './model'
import { update as taskUpdate } from './update'
import { type Placement, view as taskView } from './view'

const update = (model: Model, message: Message) => taskUpdate(model, message)

const viewIn = (placement: Placement) =>
  Submodel.defineView<Model, Message>((model, h): Html =>
    h.submodel({
      slotId: 'task',
      model,
      view: taskView,
      viewInputs: { placement, titleAttributes: [] },
      toParentMessage: message => message,
    }),
  )

const view = viewIn('Page')

/** Opens the actions Menu and lets it finish positioning and focusing. */
const openActionsMenu = [
  click(role('button', { name: 'Task actions' })),
  Command.resolve(Menu.FocusItems, Menu.Message.CompletedFocusItems()),
  Mount.resolve(Menu.AnchorMenu, Menu.Message.CompletedAnchorMenu()),
  Mount.resolve(
    Menu.PortalMenuBackdrop,
    Menu.Message.CompletedPortalMenuBackdrop(),
  ),
] as const

/** Picks an action, which closes the Menu and focuses its button again. */
const selectTaskAction = (name: string) =>
  [
    click(role('menuitem', { name })),
    Mount.expectEnded(Menu.AnchorMenu),
    Mount.expectEnded(Menu.PortalMenuBackdrop),
    Command.resolve(Menu.FocusButton, Menu.Message.CompletedFocusButton()),
  ] as const

const withTaskDetail = (taskDetail: TaskDetail): Model =>
  modifyFields(init(), { taskDetail: () => taskDetail })

describe('task page', () => {
  test('shows the Task with the Users, Project and Labels it refers to', () => {
    scene(
      { update, view },
      given(
        withTaskDetail(
          RemoteData.loaded(
            assignedWriteSpec.id,
            TaskDetails.make({
              task: { ...assignedWriteSpec, estimate: 3 },
              labels: [urgent],
              maybeAuthor: Option.some(ada),
              maybeAssignee: Option.some(grace),
              maybeProject: Option.some(launch),
            }),
          ),
        ),
      ),
      expect(role('heading', { name: 'Write the spec', level: 1 })).toExist(),
      expect(text('Grace')).toExist(),
      expect(text('Ada')).toExist(),
      expect(text('Launch')).toExist(),
      expect(text('3 points')).toExist(),
      inside(role('list'), expect(role('listitem')).toHaveText('Urgent')),
      expect(text('Agree on scope before building')).toExist(),
    )
  })

  test('says when a Task has no Assignee, Project, Labels or description', () => {
    scene(
      { update, view },
      given(
        withTaskDetail(
          RemoteData.loaded(
            buildSidebar.id,
            TaskDetails.make({
              task: buildSidebar,
              labels: [],
              maybeAuthor: Option.none(),
              maybeAssignee: Option.none(),
              maybeProject: Option.none(),
            }),
          ),
        ),
      ),
      expect(text('No one')).toExist(),
      expect(text('Unknown')).toExist(),
      expect(text('No Project')).toExist(),
      expect(text('No Labels')).toExist(),
      expect(text('No estimate')).toExist(),
      expect(text('No description')).toExist(),
    )
  })

  test('in a dialog, shows only what matters at a glance', () => {
    scene(
      { update, view: viewIn('Dialog') },
      given(
        withTaskDetail(
          RemoteData.loaded(
            assignedWriteSpec.id,
            TaskDetails.make({
              task: assignedWriteSpec,
              labels: [urgent],
              maybeAuthor: Option.some(ada),
              maybeAssignee: Option.some(grace),
              maybeProject: Option.some(launch),
            }),
          ),
        ),
      ),
      expect(role('heading', { name: 'Write the spec', level: 2 })).toExist(),
      expect(text('Grace')).toExist(),
      expect(text('Launch')).toExist(),
      expect(text('Agree on scope before building')).toExist(),
      expect(text('Author')).not.toExist(),
      expect(text('Created')).not.toExist(),
      expect(role('button', { name: 'Edit' })).toExist(),
      expect(role('button', { name: 'Task actions' })).not.toExist(),
      expect(text('Delete Task')).not.toExist(),
    )
  })

  test('says so when the Task does not exist', () => {
    scene(
      { update, view },
      given(
        withTaskDetail(RemoteData.failed(writeSpec.id, ApiError.NotFound())),
      ),
      expect(text('This Task does not exist.')).toExist(),
      expect(role('button', { name: 'Try again' })).not.toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        withTaskDetail(
          RemoteData.failed(writeSpec.id, ApiError.NetworkError()),
        ),
      ),
      expect(role('alert')).toContainText('The Task could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      expect(text('Loading Task…')).not.toExist(),
      Command.resolve(
        WaitBeforeTaskLoadingNotice,
        Message.CompletedWaitBeforeTaskLoadingNotice({
          taskIdOrReference: writeSpec.id,
        }),
      ),
      expect(text('Loading Task…')).toExist(),
      Command.resolve(
        FetchTask,
        Message.SucceededFetchTask({
          taskIdOrReference: writeSpec.id,
          taskDetails: TaskDetails.make({
            task: writeSpec,
            labels: [],
            maybeAuthor: Option.none(),
            maybeAssignee: Option.none(),
            maybeProject: Option.none(),
          }),
        }),
      ),
      expect(role('heading', { name: 'Write the spec', level: 1 })).toExist(),
    )
  })
})

describe('task history', () => {
  const loadedWriteSpec = (historyDetail: HistoryDetail): Model =>
    modifyFields(init(), {
      taskDetail: () =>
        RemoteData.loaded(
          writeSpec.id,
          TaskDetails.make({
            task: writeSpec,
            labels: [],
            maybeAuthor: Option.none(),
            maybeAssignee: Option.none(),
            maybeProject: Option.none(),
          }),
        ),
      historyDetail: () => historyDetail,
    })

  const moved = historyEvent({
    id: 'moved',
    eventType: 'ColumnChanged',
    oldValue: toDo.column.id,
    newValue: inProgress.column.id,
    createdAt: '2026-11-26T10:00:00Z',
  })
  const created = historyEvent({ id: 'created', eventType: 'TaskCreated' })

  test('is hidden until shown from the actions Menu, and can be hidden again', () => {
    scene(
      { update, view },
      given(loadedWriteSpec(RemoteData.idle())),
      expect(role('heading', { name: 'History' })).not.toExist(),
      ...openActionsMenu,
      ...selectTaskAction('Show History'),
      expect(role('heading', { name: 'History' })).toExist(),
      expect(text('Loading History…')).not.toExist(),
      Command.resolve(
        FetchHistory,
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [created],
          historyNames: roadmapHistoryNames,
        }),
      ),
      Command.resolve(
        WaitBeforeHistoryLoadingNotice,
        Message.CompletedWaitBeforeHistoryLoadingNotice({
          taskId: writeSpec.id,
        }),
      ),
      expect(text('Ada created this Task')).toExist(),
      expect(text('Loading History…')).not.toExist(),
      ...openActionsMenu,
      ...selectTaskAction('Hide History'),
      expect(role('heading', { name: 'History' })).not.toExist(),
    )
  })

  test('lists the History with when each change happened', () => {
    scene(
      { update, view },
      given(
        loadedWriteSpec(
          RemoteData.loaded(writeSpec.id, {
            historyEvents: [moved, created],
            historyNames: roadmapHistoryNames,
            olderHistory: OlderHistory.NoneLeft(),
          }),
        ),
      ),
      expect(role('heading', { name: 'History', level: 3 })).toExist(),
      expectAll(all.role('listitem')).toHaveCount(2),
      expect(text('Ada moved this Task from To do to In progress')).toExist(),
      expect(text('Ada created this Task')).toExist(),
      inside(
        role('listitem', { name: /moved this Task/ }),
        expect(selector('time')).toExist(),
      ),
      expect(role('button', { name: 'Show older History' })).not.toExist(),
    )
  })

  test('shows older History on request', () => {
    scene(
      { update, view },
      given(
        loadedWriteSpec(
          RemoteData.loaded(writeSpec.id, {
            historyEvents: [moved],
            historyNames: roadmapHistoryNames,
            olderHistory: OlderHistory.Available(),
          }),
        ),
      ),
      click(role('button', { name: 'Show older History' })),
      expect(text('Loading older History…')).toExist(),
      Command.resolve(
        FetchOlderHistory,
        Message.SucceededFetchOlderHistory({
          taskId: writeSpec.id,
          historyEvents: [created],
        }),
      ),
      expect(text('Ada created this Task')).toExist(),
      expect(role('button', { name: 'Show older History' })).not.toExist(),
    )
  })

  test('says so when a Task has no History', () => {
    scene(
      { update, view },
      given(
        loadedWriteSpec(
          RemoteData.loaded(writeSpec.id, {
            historyEvents: [],
            historyNames: roadmapHistoryNames,
            olderHistory: OlderHistory.NoneLeft(),
          }),
        ),
      ),
      expect(text('No History yet.')).toExist(),
    )
  })

  test('retries a History that could not be loaded', () => {
    scene(
      { update, view },
      given(
        loadedWriteSpec(
          RemoteData.failed(writeSpec.id, ApiError.ServerError()),
        ),
      ),
      expect(role('alert')).toContainText('The History could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        WaitBeforeHistoryLoadingNotice,
        Message.CompletedWaitBeforeHistoryLoadingNotice({
          taskId: writeSpec.id,
        }),
      ),
      expect(text('Loading History…')).toExist(),
      Command.resolve(
        FetchHistory,
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [created],
          historyNames: roadmapHistoryNames,
        }),
      ),
      expect(text('Ada created this Task')).toExist(),
    )
  })
})

describe('deleting a Task', () => {
  const inToDo = { ...assignedWriteSpec, column_id: toDo.column.id }

  const loadedInToDo = withTaskDetail(
    RemoteData.loaded(
      inToDo.id,
      TaskDetails.make({
        task: inToDo,
        labels: [],
        maybeAuthor: Option.none(),
        maybeAssignee: Option.none(),
        maybeProject: Option.none(),
      }),
    ),
  )

  const deleteDialog = role('dialog', { name: 'Delete LNCH-1?' })

  const askedToDelete = [
    ...openActionsMenu,
    ...selectTaskAction('Delete Task'),
    Command.resolve(FocusActionsButton, Message.CompletedFocusActionsButton()),
    Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
    Mount.resolve(
      Dialog.AcquireResources,
      Dialog.Message.SucceededAcquireResources(),
    ),
  ] as const

  const closedDialog = [
    Mount.expectEnded(Dialog.AcquireResources),
    Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
    expect(deleteDialog).not.toExist(),
  ] as const

  // NOTE: with foldkit 0.170.0, once a scene has ended the dialog's
  // `AcquireResources` Mount, opening the actions Menu again miscounts the
  // Mounts that end. So this file closes the delete dialog once, and Cancel is
  // tested in `story.test.ts`.
  test('asks first, naming the Task, shows a failure, then deletes', () => {
    scene(
      { update, view },
      given(loadedInToDo),
      ...askedToDelete,
      inside(
        deleteDialog,
        expect(
          text(
            '"Write the spec" will disappear from every Board and list. Its History is kept.',
          ),
        ).toExist(),
        expect(role('button', { name: 'Cancel' })).toExist(),
      ),
      click(role('button', { name: 'Delete' })),
      Command.expectExact(
        DeleteTask({
          taskId: inToDo.id,
          maybeColumnId: Option.some(toDo.column.id),
        }),
      ),
      expect(role('button', { name: 'Deleting…' })).toBeDisabled(),
      Command.resolve(
        DeleteTask,
        Message.FailedDeleteTask({
          taskId: inToDo.id,
          error: ApiError.NotFound(),
        }),
      ),
      inside(
        deleteDialog,
        expect(role('alert')).toHaveText('This Task no longer exists.'),
        click(role('button', { name: 'Delete' })),
      ),
      Command.resolve(
        DeleteTask,
        Message.SucceededDeleteTask({
          taskId: inToDo.id,
          maybeBoardId: Option.none(),
        }),
      ),
      ...closedDialog,
    )
  })
})
