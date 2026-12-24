import { Option } from 'effect'
import {
  Command,
  Mount,
  change,
  click,
  expect,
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
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { Animation, Combobox, Dialog } from '@foldkit/ui'

import { ApiError } from '../../api/client'
import { type Label, type Task } from '../../api/generated'
import { AppRoute } from '../../route'
import {
  ada,
  adaSession,
  assignedWriteSpec,
  done,
  grace,
  inProgress,
  launch,
  roadmap,
  toDo,
  urgent,
} from '../../testing/fixture'
import { drawerStyles } from '../../ui/drawer'
import * as RemoteData from '../../ui/remoteData'
import * as EditTask from './editTask'
import {
  FetchChoices,
  FetchProjects,
  FocusCancelButton,
  FocusEditButton,
  FocusKeepEditing,
  SaveTask,
} from './editTask/command'
import { Choices, FailedLabelChange } from './editTask/model'
import { type Model, init } from './model'
import * as TaskPage from './task'
import { FetchTask } from './task/command'
import { changeRoute, update } from './update'
import { view } from './view'

const blocked: Label = {
  ...urgent,
  id: '7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a71',
  name: 'Blocked',
}

/** Assigned to Grace, in the Launch Project and the To do Column. */
const task: Task = { ...assignedWriteSpec, column_id: toDo.column.id }

const taskDetails = TaskPage.TaskDetails.make({
  task,
  labels: [blocked],
  maybeAuthor: Option.some(ada),
  maybeAssignee: Option.some(grace),
  maybeProject: Option.some(launch),
})

const choices = Choices.make({
  users: [ada, grace],
  labels: [urgent, blocked],
  boardsWithColumns: [
    {
      board: roadmap,
      columns: [toDo.column, inProgress.column, done.column],
    },
  ],
})

const withTaskLoaded = (model: Model): Model =>
  modifyFields(model, {
    taskPage: () =>
      modifyFields(TaskPage.init(), {
        taskDetail: () => RemoteData.loaded(task.id, taskDetails),
      }),
  })

const onTaskPage = withTaskLoaded(
  init(AppRoute.Task({ taskIdOrReference: task.id }), adaSession),
)

const editDrawer = role('dialog', { name: 'Edit LNCH-1' })

const clickedEdit = [
  click(role('button', { name: 'Edit' })),
  Command.resolve(
    FocusEditButton,
    EditTask.Message.CompletedFocusEditButton({
      task,
      labelIds: [blocked.id],
    }),
  ),
] as const

/**
 * The drawer opens on the Task, slides in, and fetches what the form picks
 * from. Each open and close starts a new slide, numbered by `generation`.
 */
const openedDrawer = (generation: number) =>
  [
    Mount.resolve(
      Dialog.AcquireResources,
      Dialog.Message.SucceededAcquireResources(),
    ),
    Command.resolveAll(
      [
        FetchProjects,
        EditTask.Message.SucceededFetchProjects({ projects: [launch] }),
      ],
      [FetchChoices, EditTask.Message.SucceededFetchChoices({ choices })],
      [Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()],
      [
        Animation.WaitForPaint,
        Animation.Message.CompletedWaitForPaint({ generation }),
      ],
      [
        Animation.WaitForPaint,
        Animation.Message.CompletedWaitForPaint({ generation }),
      ],
      [
        Animation.WaitForAnimationSettled,
        Animation.Message.EndedAnimation({ generation }),
      ],
    ),
    Mount.resolve(
      Combobox.AttachComboboxPreventBlur,
      Combobox.Message.CompletedAttachComboboxPreventBlur(),
    ),
  ] as const

const closedDrawer = (generation: number) =>
  [
    Command.resolveAll(
      [
        Animation.WaitForPaint,
        Animation.Message.CompletedWaitForPaint({ generation }),
      ],
      [
        Animation.WaitForAnimationSettled,
        Animation.Message.EndedAnimation({ generation }),
      ],
    ),
    Mount.expectEnded(
      Dialog.AcquireResources,
      Combobox.AttachComboboxPreventBlur,
    ),
    Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
    expect(editDrawer).not.toExist(),
  ] as const

const savedTask: Task = {
  ...task,
  title: 'Write the full spec',
  assigned_to: null,
  column_id: done.column.id,
  estimate: 1.5,
}

const failedAttachUrgent = FailedLabelChange.make({
  labelId: urgent.id,
  labelChange: 'Attach',
  error: ApiError.ServerError(),
})

// NOTE: with foldkit 0.170.0, once one scene in a file has ended the drawer's
// `AcquireResources` Mount, the next scene that ends it reports one more ended
// Mount than it rendered. So only this file's first scene closes the drawer.
describe('editing a Task', () => {
  test('edits each field, saves after failed tries, and asks before discarding', () => {
    scene(
      { update, view },
      given(onTaskPage),
      ...clickedEdit,
      ...openedDrawer(1),
      inside(
        editDrawer,
        expect(role('heading', { name: 'Edit LNCH-1' })).toExist(),
        expect(label('Title')).toHaveValue('Write the spec'),
        expect(label('Description (optional)')).toHaveValue(
          'Agree on scope before building',
        ),
        expect(label('Project')).toHaveValue('Launch'),
        expect(label('Project')).toHaveAccessibleDescription(
          'Changing the Project keeps the Task Reference LNCH-1.',
        ),
        expect(label('Assignee')).toHaveValue(grace.id),
        expect(label('Column')).toHaveValue(toDo.column.id),
        expect(role('checkbox', { name: 'Blocked' })).toHaveAttr(
          'aria-checked',
          'true',
        ),
        expect(role('checkbox', { name: 'Urgent' })).toHaveAttr(
          'aria-checked',
          'false',
        ),
        expect(role('button', { name: 'Save' })).toBeDisabled(),
        type(label('Title'), 'Write the full spec'),
        change(label('Assignee'), ''),
        change(label('Column'), done.column.id),
        expect(label('Estimate (optional)')).toHaveValue(''),
        type(label('Estimate (optional)'), '1.5'),
        expect(label('Estimate (optional)')).toHaveValue('1.5'),
        click(role('checkbox', { name: 'Urgent' })),
        expect(role('button', { name: 'Save' })).toBeEnabled(),
      ),
      submit(role('form')),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: {
            title: 'Write the full spec',
            assigned_to: null,
            column_id: done.column.id,
            estimate: 1.5,
          },
          attachLabelIds: [urgent.id],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        EditTask.Message.FailedSaveTask({
          taskId: task.id,
          error: ApiError.NetworkError(),
        }),
      ),
      inside(
        editDrawer,
        expect(role('alert')).toContainText('Your changes were not saved.'),
        expect(label('Title')).toHaveValue('Write the full spec'),
      ),
      submit(role('form')),
      Command.resolve(
        SaveTask,
        EditTask.Message.PartlyFailedSaveTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
          failedLabelChanges: [failedAttachUrgent],
        }),
      ),
      Command.resolve(
        FetchTask,
        TaskPage.Message.SucceededFetchTask({
          taskIdOrReference: task.id,
          taskDetails: modifyFields(taskDetails, {
            task: () => savedTask,
            maybeAssignee: () => Option.none(),
          }),
        }),
      ),
      inside(
        editDrawer,
        expect(role('alert')).toContainText('Urgent was not added.'),
        expect(role('checkbox', { name: 'Urgent' })).toHaveAttr(
          'aria-checked',
          'true',
        ),
      ),
      expect(role('heading', { name: 'Write the full spec' })).toExist(),
      expect(text('1.5 points')).toExist(),
      submit(role('form')),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: {},
          attachLabelIds: [urgent.id],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        EditTask.Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      ...closedDrawer(2),
      Command.resolve(
        FetchTask,
        TaskPage.Message.SucceededFetchTask({
          taskIdOrReference: task.id,
          taskDetails: modifyFields(taskDetails, {
            task: () => savedTask,
            labels: () => [urgent, blocked],
            maybeAssignee: () => Option.none(),
          }),
        }),
      ),
      expect(text('Urgent')).toExist(),

      ...clickedEdit,
      ...openedDrawer(3),
      type(label('Title'), 'Something else'),
      click(role('button', { name: 'Cancel' })),
      Command.resolve(
        FocusKeepEditing,
        EditTask.Message.CompletedFocusKeepEditing(),
      ),
      inside(
        editDrawer,
        expect(role('group', { name: 'Discard your changes?' })).toExist(),
        expect(role('button', { name: 'Save' })).not.toExist(),
        click(role('button', { name: 'Keep editing' })),
      ),
      Command.resolve(
        FocusCancelButton,
        EditTask.Message.CompletedFocusCancelButton(),
      ),
      expect(label('Title')).toHaveValue('Something else'),
      click(selector(`.${drawerStyles.backdrop}`)),
      Command.resolve(
        FocusKeepEditing,
        EditTask.Message.CompletedFocusKeepEditing(),
      ),
      click(role('button', { name: 'Discard' })),
      ...closedDrawer(4),
      Command.expectNone(),
    )
  })

  test('opens from the Task dialog over the Board', () => {
    scene(
      { update, view },
      given(
        withTaskLoaded(
          changeRoute(
            init(
              AppRoute.Board({ boardId: roadmap.id, layout: 'Columns' }),
              adaSession,
            ),
            AppRoute.BoardTask({
              boardId: roadmap.id,
              taskIdOrReference: task.id,
              layout: 'Columns',
            }),
          ).model,
        ),
      ),
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      inside(
        role('dialog', { name: 'Write the spec' }),
        click(role('button', { name: 'Edit' })),
      ),
      Command.resolve(
        FocusEditButton,
        EditTask.Message.CompletedFocusEditButton({
          task,
          labelIds: [blocked.id],
        }),
      ),
      ...openedDrawer(1),
      expect(editDrawer).toExist(),
      inside(editDrawer, expect(label('Title')).toHaveValue('Write the spec')),
    )
  })

  test('says when the Assignees, Columns and Labels could not be loaded', () => {
    scene(
      { update, view },
      given(onTaskPage),
      ...clickedEdit,
      Mount.resolve(
        Dialog.AcquireResources,
        Dialog.Message.SucceededAcquireResources(),
      ),
      Command.resolveAll(
        [
          FetchProjects,
          EditTask.Message.SucceededFetchProjects({ projects: [launch] }),
        ],
        [
          FetchChoices,
          EditTask.Message.FailedFetchChoices({
            error: ApiError.ServerError(),
          }),
        ],
        [Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()],
        [
          Animation.WaitForPaint,
          Animation.Message.CompletedWaitForPaint({ generation: 1 }),
        ],
        [
          Animation.WaitForPaint,
          Animation.Message.CompletedWaitForPaint({ generation: 1 }),
        ],
        [
          Animation.WaitForAnimationSettled,
          Animation.Message.EndedAnimation({ generation: 1 }),
        ],
      ),
      Mount.resolve(
        Combobox.AttachComboboxPreventBlur,
        Combobox.Message.CompletedAttachComboboxPreventBlur(),
      ),
      inside(
        editDrawer,
        expect(role('alert')).toContainText(
          'The Assignees, Columns and Labels could not be loaded.',
        ),
        click(role('button', { name: 'Try again' })),
      ),
      Command.resolve(
        FetchChoices,
        EditTask.Message.SucceededFetchChoices({ choices }),
      ),
      expect(label('Assignee')).toHaveValue(grace.id),
    )
  })
})
