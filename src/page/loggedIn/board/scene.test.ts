import { Option } from 'effect'
import {
  Command,
  Mount,
  all,
  click,
  expect,
  expectAll,
  expectHandled,
  focus,
  given,
  inside,
  keydown,
  label,
  role,
  scene,
  submit,
  text,
  type,
} from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { Combobox, Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Task } from '../../../api/generated'
import {
  done,
  inProgress,
  launch,
  roadmap,
  toDo,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { Submission } from '../../../ui/submission'
import * as BoardDetail from '../boardDetail'
import {
  FetchBoard,
  WaitBeforeBoardLoadingNotice,
} from '../boardDetail/command'
import { NavigateToBoardTask } from './command'
import { Message } from './message'
import { FailedMove, type Model, init } from './model'
import * as NewTask from './newTask'
import {
  CreateTask,
  FetchProjects,
  FocusAddTaskButton,
  FocusTitleInput,
} from './newTask/command'
import { ProjectChoices, initProjectPicker } from './newTask/model'
import { update as boardUpdate } from './update'
import { view } from './view'

const update = (model: Model, message: Message) => boardUpdate(model, message)

const withBoardDetail = (boardDetail: BoardDetail.Model): Model =>
  modifyFields(init(), { boardDetail: () => boardDetail })

const loadedRoadmap = withBoardDetail(
  RemoteData.loaded(roadmap.id, {
    board: roadmap,
    boardColumns: [toDo, inProgress],
  }),
)

const fetchedProjects = (projects: ReadonlyArray<typeof launch>) =>
  Command.resolve(
    FetchProjects,
    NewTask.Message.SucceededFetchProjects({ projects }),
  )

const mountedProjectPicker = Mount.resolve(
  Combobox.AttachComboboxPreventBlur,
  Combobox.Message.CompletedAttachComboboxPreventBlur(),
)

const openedProjectPicker = Mount.resolveAll(
  [
    Combobox.PortalComboboxBackdrop,
    Combobox.Message.CompletedPortalComboboxBackdrop(),
  ],
  [Combobox.AnchorCombobox, Combobox.Message.CompletedAnchorCombobox()],
)

const unmountedProjectPicker = Mount.expectEnded(
  Combobox.AttachComboboxPreventBlur,
)

describe('board page', () => {
  test('shows the Columns in Position order', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, {
            board: roadmap,
            boardColumns: [done, toDo, inProgress],
          }),
        ),
      ),
      expect(role('heading', { name: 'Roadmap', level: 1 })).toExist(),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do.*In progress.*Done/,
      ),
    )
  })

  test('shows each Column as a list of draggable Tasks', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(label('2 Tasks')).toHaveText('2'),
      inside(
        role('listbox', { name: 'To do' }),
        expectAll(all.role('option')).toHaveCount(2),
      ),
      expect(role('option', { name: /Write the spec/ })).toHaveAttr(
        'aria-roledescription',
        'draggable',
      ),
      expect(text('Agree on scope before building')).toExist(),
      expect(text('LNCH-1')).toExist(),
      expect(role('listbox', { name: 'In progress' })).toExist(),
      expect(label('0 Tasks')).toExist(),
      expect(text('No Tasks')).toExist(),
    )
  })

  test('opens a Task that is clicked', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('option', { name: /Write the spec/ })),
      Command.expectExact(
        NavigateToBoardTask({ boardId: roadmap.id, reference: 'LNCH-1' }),
      ),
      Command.resolve(
        NavigateToBoardTask,
        Message.CompletedNavigateToBoardTask(),
      ),
    )
  })

  test('opens a Task with Enter and picks it up with Space', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      keydown(role('option', { name: /Write the spec/ }), 'Enter'),
      Command.expectExact(NavigateToBoardTask),
      Command.resolve(
        NavigateToBoardTask,
        Message.CompletedNavigateToBoardTask(),
      ),
      keydown(role('option', { name: /Write the spec/ }), ' '),
      expectHandled(),
      Command.expectNone(),
    )
  })

  test('explains the keyboard controls on request', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(role('table')).not.toExist(),
      click(role('button', { name: 'Keyboard controls' })),
      Mount.resolve(
        Popover.AnchorPopover,
        Popover.Message.CompletedAnchorPopover(),
      ),
      Mount.resolve(
        Popover.PortalPopoverBackdrop,
        Popover.Message.CompletedPortalPopoverBackdrop(),
      ),
      expect(
        role('table', { name: 'Moving Tasks with the keyboard' }),
      ).toExist(),
      expect(role('row', { name: /Open a Task/ })).toContainText('Enter'),
      expect(role('row', { name: /Pick up a Task/ })).toContainText('Space'),
      expect(role('row', { name: /Space or Enter/ })).toContainText('Drop it'),
      expect(role('row', { name: /← or →/ })).toContainText(
        'Move it to the previous or next Column',
      ),
    )
  })

  test('says so when a Move was rejected, until dismissed', () => {
    scene(
      { update, view },
      given(
        modifyFields(loadedRoadmap, {
          maybeFailedMove: () =>
            Option.some(
              FailedMove.Rejected({
                taskTitle: 'Write the spec',
                columnName: 'To do',
              }),
            ),
        }),
      ),
      expect(role('alert')).toContainText(
        '"Write the spec" could not be moved, so it is back in To do.',
      ),
      click(role('button', { name: 'Dismiss' })),
      expect(role('alert')).not.toExist(),
    )
  })

  test('says the Board was loaded again when it changed during a Move', () => {
    scene(
      { update, view },
      given(
        modifyFields(loadedRoadmap, {
          maybeFailedMove: () =>
            Option.some(
              FailedMove.BoardChanged({ taskTitle: 'Write the spec' }),
            ),
        }),
      ),
      expect(role('alert')).toContainText(
        'The Board changed while you moved "Write the spec", so it has been loaded again. Try the move again.',
      ),
    )
  })

  test('links back to all Boards', () => {
    scene(
      { update, view },
      given(withBoardDetail(RemoteData.loading(roadmap.id))),
      expect(text('Loading Board…')).not.toExist(),
      expect(role('link', { name: '← All Boards' })).toHaveAttr(
        'href',
        '/boards',
      ),
    )
  })

  test('points to Config when the Board has no Columns', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [] }),
        ),
      ),
      expect(text(/This Board has no Columns yet\./)).toExist(),
      expect(role('link', { name: 'Add Columns in Config' })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}/config`,
      ),
    )
  })

  test('links to the Board config from its header', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(role('link', { name: /Config/ })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}/config`,
      ),
    )
  })

  test('says so when the Board does not exist', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(RemoteData.failed(roadmap.id, ApiError.NotFound())),
      ),
      expect(text('This Board does not exist.')).toExist(),
      expect(role('button', { name: 'Try again' })).not.toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(RemoteData.failed(roadmap.id, ApiError.NetworkError())),
      ),
      click(role('button', { name: 'Try again' })),
      expect(text('Loading Board…')).not.toExist(),
      Command.resolve(
        WaitBeforeBoardLoadingNotice,
        BoardDetail.Message.CompletedWaitBeforeBoardLoadingNotice({
          boardId: roadmap.id,
        }),
      ),
      expect(text('Loading Board…')).toExist(),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo],
        }),
      ),
      expect(role('heading', { name: 'To do' })).toExist(),
    )
  })

  test('adds a Task to the bottom of a Column', () => {
    const shipIt = Task.make({
      id: 'ship-it',
      reference: 'LNCH-3',
      reference_number: 3,
      project_id: launch.id,
      title: 'Ship it',
      description: 'Release to everyone',
      column_id: inProgress.column.id,
      created_at: '2026-12-07T10:00:00Z',
      updated_at: '2026-12-07T10:00:00Z',
    })

    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to In progress' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      fetchedProjects([launch]),
      mountedProjectPicker,
      expect(role('form', { name: 'New Task in To do' })).not.toExist(),
      inside(
        role('form', { name: 'New Task in In progress' }),
        type(label('Title'), 'Ship it'),
        type(label('Description (optional)'), 'Release to everyone'),
        type(label('Project'), 'lau'),
      ),
      openedProjectPicker,
      click(role('option', { name: 'Launch' })),
      Command.resolve(
        Combobox.FocusInput,
        Combobox.Message.CompletedFocusInput(),
      ),
      Mount.expectEnded(
        Combobox.PortalComboboxBackdrop,
        Combobox.AnchorCombobox,
      ),
      expect(label('Project')).toHaveValue('Launch'),
      submit(role('form', { name: 'New Task in In progress' })),
      Command.expectExact(
        CreateTask({
          columnId: inProgress.column.id,
          title: 'Ship it',
          description: 'Release to everyone',
          projectId: launch.id,
        }),
      ),
      Command.resolve(
        CreateTask,
        NewTask.Message.SucceededCreateTask({
          columnId: inProgress.column.id,
          task: shipIt,
        }),
      ),
      Command.resolve(
        FocusAddTaskButton,
        NewTask.Message.CompletedFocusAddTaskButton(),
      ),
      inside(
        role('listbox', { name: 'In progress' }),
        expect(role('option', { name: /Ship it/ })).toExist(),
      ),
      unmountedProjectPicker,
      expect(label('1 Task')).toExist(),
      expect(role('form', { name: 'New Task in In progress' })).not.toExist(),
      expect(role('button', { name: 'Add Task to In progress' })).toExist(),
    )
  })

  test('a Task needs a title and a Project before it can be added', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      fetchedProjects([launch]),
      mountedProjectPicker,
      expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      type(label('Title'), 'Ship it'),
      expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      focus(label('Project')),
      openedProjectPicker,
      click(role('option', { name: 'Launch' })),
      Command.resolve(
        Combobox.FocusInput,
        Combobox.Message.CompletedFocusInput(),
      ),
      Mount.expectEnded(
        Combobox.PortalComboboxBackdrop,
        Combobox.AnchorCombobox,
      ),
      expect(role('button', { name: 'Add Task' })).toBeEnabled(),
    )
  })

  // NOTE: no Projects, so the Project picker never renders here. With foldkit
  // 0.170.0, a second scene in one file whose Combobox mounts and unmounts
  // reports one more ended `AttachComboboxPreventBlur` than it rendered.
  test('Escape closes the New Task form', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      fetchedProjects([]),
      keydown(label('Title'), 'Escape'),
      Command.resolve(
        FocusAddTaskButton,
        NewTask.Message.CompletedFocusAddTaskButton(),
      ),
      expect(role('form', { name: 'New Task in To do' })).not.toExist(),
      expect(role('button', { name: 'Add Task to To do' })).toExist(),
    )
  })

  test('says why a Task could not be added', () => {
    scene(
      { update, view },
      given(
        modifyFields(loadedRoadmap, {
          newTask: () =>
            NewTask.Model.Open({
              columnId: toDo.column.id,
              title: 'Ship it',
              description: '',
              projectChoices: ProjectChoices.Success({ data: [launch] }),
              projectPicker: initProjectPicker(),
              maybeProjectId: Option.none(),
              submission: Submission.Failed({ error: ApiError.NotFound() }),
            }),
        }),
      ),
      mountedProjectPicker,
      inside(
        role('form', { name: 'New Task in To do' }),
        expect(role('alert')).toHaveText('This Column no longer exists.'),
      ),
      expect(label('Title')).toHaveValue('Ship it'),
    )
  })

  test('clicking into the Project field lists every Project', () => {
    const beta = { ...launch, id: 'beta-project', name: 'Beta' }
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      fetchedProjects([launch, beta]),
      mountedProjectPicker,
      expect(role('option', { name: 'Launch' })).not.toExist(),
      focus(label('Project')),
      openedProjectPicker,
      expect(role('option', { name: 'Launch' })).toExist(),
      expect(role('option', { name: 'Beta' })).toExist(),
    )
  })

  test('a Task cannot be added until there is a Project', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      fetchedProjects([]),
      inside(
        role('form', { name: 'New Task in To do' }),
        expect(text(/Every Task needs a Project/)).toExist(),
        expect(role('link', { name: 'Create a Project' })).toHaveAttr(
          'href',
          '/projects',
        ),
        type(label('Title'), 'Ship it'),
        expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      ),
      submit(role('form', { name: 'New Task in To do' })),
      Command.expectNone(),
    )
  })

  test('Projects that could not be loaded can be loaded again', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      expect(text('Loading Projects…')).toExist(),
      Command.resolve(
        FetchProjects,
        NewTask.Message.FailedFetchProjects({ error: ApiError.ServerError() }),
      ),
      inside(
        role('form', { name: 'New Task in To do' }),
        expect(role('alert')).toContainText(
          'The Projects could not be loaded.',
        ),
        click(role('button', { name: 'Try again' })),
      ),
      fetchedProjects([launch]),
      mountedProjectPicker,
      expect(label('Project')).toExist(),
    )
  })
})
