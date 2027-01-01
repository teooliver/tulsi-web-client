import { Array } from 'effect'
import {
  Command,
  change,
  click,
  expect,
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

import { ApiError } from '../../../api/client'
import { done, inProgress, roadmap, toDo } from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import * as BoardDetail from '../boardDetail'
import {
  FetchBoard,
  WaitBeforeBoardLoadingNotice,
} from '../boardDetail/command'
import {
  DeleteColumn,
  FocusCancelDeleteColumn,
  FocusRenameInput,
  MakeDefaultColumn,
  RenameColumn,
  SaveColumnOrder,
} from './command'
import { Message } from './message'
import { type Model, TaskDestination, init } from './model'
import * as NewColumn from './newColumn'
import { CreateColumn, FocusNameInput } from './newColumn/command'
import { update as boardConfigUpdate } from './update'
import { view } from './view'

const update = (model: Model, message: Message) =>
  boardConfigUpdate(model, message)

const withBoardDetail = (boardDetail: BoardDetail.Model): Model =>
  modifyFields(init(), { boardDetail: () => boardDetail })

const roadmapConfig = withBoardDetail(
  RemoteData.loaded(roadmap.id, {
    board: roadmap,
    boardColumns: [inProgress, toDo],
  }),
)

describe('board config', () => {
  test('lists the Columns in Position order with their Task counts', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      expect(role('heading', { name: 'Config', level: 1 })).toExist(),
      expect(role('link', { name: '← Back to Roadmap' })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}`,
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do2 Tasks.*In progress0 Tasks/,
      ),
    )
  })

  test('adds a Column after the last one', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      click(role('button', { name: '+ Add Column' })),
      Command.resolve(
        FocusNameInput,
        NewColumn.Message.CompletedFocusNameInput(),
      ),
      type(label('Column name'), 'Done'),
      submit(role('form', { name: 'New Column' })),
      Command.expectExact(
        CreateColumn({
          boardId: roadmap.id,
          name: 'Done',
          position: 2,
        }),
      ),
      Command.resolve(
        CreateColumn,
        NewColumn.Message.SucceededCreateColumn({ column: done.column }),
      ),
      Command.resolve(
        FocusNameInput,
        NewColumn.Message.CompletedFocusNameInput(),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /To do.*In progress.*Done/,
      ),
      expect(label('Column name')).toHaveValue(''),
    )
  })

  test('adds the first Column to an empty Board', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, {
            board: modifyFields(roadmap, { default_column_id: () => null }),
            boardColumns: [],
          }),
        ),
      ),
      expect(text('This Board has no Columns yet.')).toExist(),
      click(role('button', { name: '+ Add Column' })),
      Command.resolve(
        FocusNameInput,
        NewColumn.Message.CompletedFocusNameInput(),
      ),
      type(label('Column name'), 'To do'),
      submit(role('form', { name: 'New Column' })),
      Command.expectExact(
        CreateColumn({
          boardId: roadmap.id,
          name: 'To do',
          position: 0,
        }),
      ),
      Command.resolve(
        CreateColumn,
        NewColumn.Message.SucceededCreateColumn({ column: toDo.column }),
      ),
      Command.resolve(
        FocusNameInput,
        NewColumn.Message.CompletedFocusNameInput(),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do0 TasksDefault/,
      ),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(RemoteData.failed(roadmap.id, ApiError.ServerError())),
      ),
      expect(role('alert')).toContainText(
        'The Board config could not be loaded.',
      ),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo],
        }),
      ),
      Command.resolve(
        WaitBeforeBoardLoadingNotice,
        BoardDetail.Message.CompletedWaitBeforeBoardLoadingNotice({
          boardId: roadmap.id,
        }),
      ),
      expect(role('heading', { name: 'Config' })).toExist(),
      expect(text('Loading Board config…')).not.toExist(),
    )
  })
})

describe('reordering Columns', () => {
  test('moves a Column left and saves the new Positions', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      expect(role('button', { name: 'Move To do left' })).toBeDisabled(),
      expect(role('button', { name: 'Move In progress right' })).toBeDisabled(),
      click(role('button', { name: 'Move In progress left' })),
      Command.expectExact(
        SaveColumnOrder({
          boardId: roadmap.id,
          columnPositions: [
            { columnId: inProgress.column.id, position: 0 },
            { columnId: toDo.column.id, position: 1 },
          ],
        }),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^In progress.*To do/,
      ),
      expect(role('button', { name: 'Move To do left' })).toBeDisabled(),
      Command.resolve(SaveColumnOrder, Message.SucceededSaveColumnOrder()),
      expect(role('button', { name: 'Move To do left' })).not.toBeDisabled(),
    )
  })

  test('reloads the Columns when the new order could not be saved', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      click(role('button', { name: 'Move In progress left' })),
      Command.resolve(
        SaveColumnOrder,
        Message.FailedSaveColumnOrder({ error: ApiError.ServerError() }),
      ),
      expect(role('alert')).toContainText('The new order could not be saved.'),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo, inProgress],
        }),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do.*In progress/,
      ),
      click(role('button', { name: 'Dismiss' })),
      expect(role('alert')).not.toExist(),
    )
  })
})

describe('the Default Column', () => {
  const columnList = role('list', { name: 'Columns' })
  const makeInProgressDefault = role('button', {
    name: 'Make default: In progress',
  })

  test('is marked, and every other Column can become it', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      expect(columnList).toHaveText(/^To do2 TasksDefault.*In progress0 Tasks/),
      expect(columnList).not.toHaveText(/In progress0 TasksDefault/),
      expect(role('button', { name: 'Make default: To do' })).not.toExist(),
      expect(makeInProgressDefault).toHaveAttr(
        'title',
        'New Tasks on this Board will start in In progress, unless you pick another Column.',
      ),
      click(makeInProgressDefault),
      Command.expectExact(
        MakeDefaultColumn({
          boardId: roadmap.id,
          columnId: inProgress.column.id,
        }),
      ),
      expect(makeInProgressDefault).toHaveText('Saving…'),
      expect(makeInProgressDefault).toBeDisabled(),
      expect(role('button', { name: 'Delete In progress' })).toBeDisabled(),
      Command.resolve(
        MakeDefaultColumn,
        Message.SucceededMakeDefaultColumn({
          board: modifyFields(roadmap, {
            default_column_id: () => inProgress.column.id,
          }),
        }),
      ),
      expect(columnList).toHaveText(/^To do2 Tasks.*In progress0 TasksDefault/),
      expect(columnList).not.toHaveText(/To do2 TasksDefault/),
      expect(makeInProgressDefault).not.toExist(),
      expect(role('button', { name: 'Make default: To do' })).toExist(),
      expect(role('button', { name: 'Delete In progress' })).not.toBeDisabled(),
    )
  })

  test('keeps its mark when the change fails, and the page says so', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      click(makeInProgressDefault),
      Command.resolve(
        MakeDefaultColumn,
        Message.FailedMakeDefaultColumn({
          columnId: inProgress.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      expect(role('alert')).toContainText(
        '"In progress" could not be made the Default Column.',
      ),
      expect(columnList).toHaveText(/^To do2 TasksDefault/),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo, inProgress],
        }),
      ),
      expect(columnList).toHaveText(/^To do2 TasksDefault/),
      expect(makeInProgressDefault).not.toBeDisabled(),
    )
  })
})

describe('renaming a Column', () => {
  const openRenameToDo = [
    click(role('button', { name: 'Rename To do' })),
    Command.resolve(FocusRenameInput, Message.CompletedFocusRenameInput()),
  ]

  test('saves the new name', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openRenameToDo,
      expect(label('New name')).toHaveValue('To do'),
      type(label('New name'), ' Backlog '),
      submit(role('form', { name: 'Rename To do' })),
      Command.expectExact(
        RenameColumn({
          boardId: roadmap.id,
          columnId: toDo.column.id,
          name: 'Backlog',
        }),
      ),
      Command.resolve(
        RenameColumn,
        Message.SucceededRenameColumn({
          column: modifyFields(toDo.column, { name: () => 'Backlog' }),
        }),
      ),
      expect(role('form', { name: 'Rename To do' })).not.toExist(),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^Backlog.*In progress/,
      ),
    )
  })

  test('keeps the new name when it could not be saved', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openRenameToDo,
      type(label('New name'), 'Backlog'),
      submit(role('form', { name: 'Rename To do' })),
      Command.resolve(
        RenameColumn,
        Message.FailedRenameColumn({
          columnId: toDo.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      expect(role('alert')).toHaveText(
        'The Column could not be renamed. Something went wrong. Please try again.',
      ),
      expect(label('New name')).toHaveValue('Backlog'),
    )
  })

  test('Escape leaves the name as it was', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openRenameToDo,
      type(label('New name'), 'Backlog'),
      keydown(label('New name'), 'Escape'),
      expect(role('form', { name: 'Rename To do' })).not.toExist(),
      expect(role('list', { name: 'Columns' })).toHaveText(/^To do/),
    )
  })
})

describe('deleting a Column', () => {
  const openDeleteToDo = [
    click(role('button', { name: 'Delete To do' })),
    Command.resolve(
      FocusCancelDeleteColumn,
      Message.CompletedFocusCancelDeleteColumn(),
    ),
  ]

  test("moves the Column's Tasks to the Column beside it, then deletes it", () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openDeleteToDo,
      inside(
        role('group', { name: 'Delete To do' }),
        expect(label('Move its 2 Tasks to')).toHaveValue(inProgress.column.id),
        expect(text('They will be moved to In progress first.')).toExist(),
      ),
      click(role('button', { name: 'Delete Column' })),
      Command.expectExact(
        DeleteColumn({
          boardId: roadmap.id,
          columnId: toDo.column.id,
          taskIds: Array.map(toDo.tasks, task => task.id),
          destination: TaskDestination.Column({
            columnId: inProgress.column.id,
          }),
        }),
      ),
      expect(role('button', { name: 'Deleting…' })).toBeDisabled(),
      Command.resolve(
        DeleteColumn,
        Message.SucceededDeleteColumn({
          columnId: toDo.column.id,
          destination: TaskDestination.Column({
            columnId: inProgress.column.id,
          }),
        }),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^In progress2 TasksDefault/,
      ),
    )
  })

  test('can let the Tasks leave the Board instead', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openDeleteToDo,
      change(label('Move its 2 Tasks to'), 'off-board'),
      expect(text(/They will leave this Board\./)).toExist(),
      click(role('button', { name: 'Delete Column' })),
      Command.expectExact(
        DeleteColumn({
          boardId: roadmap.id,
          columnId: toDo.column.id,
          taskIds: Array.map(toDo.tasks, task => task.id),
          destination: TaskDestination.OffBoard(),
        }),
      ),
      Command.resolve(
        DeleteColumn,
        Message.SucceededDeleteColumn({
          columnId: toDo.column.id,
          destination: TaskDestination.OffBoard(),
        }),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^In progress0 Tasks/,
      ),
    )
  })

  test('asks no more than that for a Column without Tasks', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      click(role('button', { name: 'Delete In progress' })),
      Command.resolve(
        FocusCancelDeleteColumn,
        Message.CompletedFocusCancelDeleteColumn(),
      ),
      inside(
        role('group', { name: 'Delete In progress' }),
        expect(text('It has no Tasks.')).toExist(),
        expect(role('combobox')).not.toExist(),
      ),
    )
  })

  test('cancelling keeps the Column', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openDeleteToDo,
      click(role('button', { name: 'Cancel' })),
      expect(role('group', { name: 'Delete To do' })).not.toExist(),
      expect(role('button', { name: 'Delete To do' })).toExist(),
    )
  })

  test('reloads the Columns when the delete failed part way', () => {
    scene(
      { update, view },
      given(roadmapConfig),
      ...openDeleteToDo,
      click(role('button', { name: 'Delete Column' })),
      Command.resolve(
        DeleteColumn,
        Message.FailedDeleteColumn({
          columnId: toDo.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      expect(role('alert')).toContainText('"To do" could not be deleted.'),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo, inProgress],
        }),
      ),
      expect(role('button', { name: 'Delete To do' })).toExist(),
    )
  })
})
