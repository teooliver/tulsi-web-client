import { Option } from 'effect'
import {
  Command,
  Mount,
  all,
  click,
  expect,
  expectAll,
  expectHandled,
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

import { Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Task } from '../../../api/generated'
import {
  adaSession,
  done,
  inProgress,
  roadmap,
  toDo,
} from '../../../testing/fixture'
import { Submission } from '../../../ui/submission'
import { FetchBoard, NavigateToBoardTask } from './command'
import { Message } from './message'
import { BoardDetail, FailedMove, type Model, init } from './model'
import * as NewTask from './newTask'
import {
  CreateTask,
  FocusAddTaskButton,
  FocusTitleInput,
} from './newTask/command'
import { update as boardUpdate } from './update'
import { view } from './view'

const update = (model: Model, message: Message) =>
  boardUpdate(model, message, adaSession.token)

const withBoardDetail = (boardDetail: BoardDetail): Model =>
  modifyFields(init(), { boardDetail: () => boardDetail })

const loadedRoadmap = withBoardDetail(
  BoardDetail.Loaded({ board: roadmap, boardColumns: [toDo, inProgress] }),
)

describe('board page', () => {
  test('shows the Columns in Position order', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          BoardDetail.Loaded({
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
      Command.expectExact(NavigateToBoardTask),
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
              FailedMove.make({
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

  test('links back to all Boards', () => {
    scene(
      { update, view },
      given(withBoardDetail(BoardDetail.Loading({ boardId: roadmap.id }))),
      expect(text('Loading Board…')).toExist(),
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
          BoardDetail.Loaded({ board: roadmap, boardColumns: [] }),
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
        withBoardDetail(
          BoardDetail.Failed({
            boardId: roadmap.id,
            error: ApiError.NotFound(),
          }),
        ),
      ),
      expect(text('This Board does not exist.')).toExist(),
      expect(role('button', { name: 'Try again' })).not.toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          BoardDetail.Failed({
            boardId: roadmap.id,
            error: ApiError.NetworkError(),
          }),
        ),
      ),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchBoard,
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
      expect(role('heading', { name: 'To do' })).toExist(),
    )
  })

  test('adds a Task to the bottom of a Column', () => {
    const shipIt = Task.make({
      id: 'ship-it',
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
      expect(role('form', { name: 'New Task in To do' })).not.toExist(),
      inside(
        role('form', { name: 'New Task in In progress' }),
        type(label('Title'), 'Ship it'),
        type(label('Description (optional)'), 'Release to everyone'),
      ),
      submit(role('form', { name: 'New Task in In progress' })),
      Command.expectExact(
        CreateTask({
          token: adaSession.token,
          columnId: inProgress.column.id,
          title: 'Ship it',
          description: 'Release to everyone',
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
      expect(label('1 Task')).toExist(),
      expect(role('form', { name: 'New Task in In progress' })).not.toExist(),
      expect(role('button', { name: 'Add Task to In progress' })).toExist(),
    )
  })

  test('a Task needs a title before it can be added', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
      expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      type(label('Title'), 'Ship it'),
      expect(role('button', { name: 'Add Task' })).toBeEnabled(),
    )
  })

  test('Escape closes the New Task form', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('button', { name: 'Add Task to To do' })),
      Command.resolve(
        FocusTitleInput,
        NewTask.Message.CompletedFocusTitleInput(),
      ),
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
              submission: Submission.Failed({ error: ApiError.NotFound() }),
            }),
        }),
      ),
      inside(
        role('form', { name: 'New Task in To do' }),
        expect(role('alert')).toHaveText('This Column no longer exists.'),
      ),
      expect(label('Title')).toHaveValue('Ship it'),
    )
  })
})
