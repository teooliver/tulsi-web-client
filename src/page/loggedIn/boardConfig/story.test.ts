import { Array, Option } from 'effect'
import { AsyncData } from 'foldkit'
import { Command, given, message, model, story } from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { done, inProgress, roadmap, toDo } from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { Submission } from '../../../ui/submission'
import * as BoardDetail from '../boardDetail'
import { FetchBoard } from '../boardDetail/command'
import { MakeDefaultColumn, SaveColumnOrder } from './command'
import { Message } from './message'
import {
  ColumnAction,
  ColumnOrder,
  DefaultColumnChange,
  FailedChange,
  type Model,
  TaskDestination,
  init,
} from './model'
import * as NewColumn from './newColumn'
import { update as boardConfigUpdate, load } from './update'

const update = (model: Model, message: Message) =>
  boardConfigUpdate(model, message)

const roadmapConfig = modifyFields(init(), {
  boardDetail: () =>
    RemoteData.loaded(roadmap.id, {
      board: roadmap,
      boardColumns: [toDo, inProgress],
    }),
})

const withColumnAction = (columnAction: ColumnAction): Model =>
  modifyFields(roadmapConfig, { columnAction: () => columnAction })

const deletingToDo = withColumnAction(
  ColumnAction.Deleting({
    columnId: toDo.column.id,
    destination: TaskDestination.OffBoard(),
  }),
)

const columnIds = (model: Model) =>
  Option.match(RemoteData.getData(model.boardDetail), {
    onNone: () => [],
    onSome: ({ boardColumns }) =>
      Array.map(boardColumns, ({ column }) => column.id),
  })

describe('reordering', () => {
  test('a Column cannot move again until the new order is saved', () => {
    story(
      update,
      given(
        modifyFields(roadmapConfig, {
          columnOrder: () => ColumnOrder.Saving(),
        }),
      ),
      message(
        Message.ClickedMoveColumn({
          columnId: inProgress.column.id,
          direction: 'Left',
        }),
      ),
      model(model => {
        expect(columnIds(model)).toEqual([toDo.column.id, inProgress.column.id])
      }),
      Command.expectNone(),
    )
  })

  test('Columns cannot move while one is being deleted', () => {
    story(
      update,
      given(deletingToDo),
      message(
        Message.ClickedMoveColumn({
          columnId: inProgress.column.id,
          direction: 'Left',
        }),
      ),
      Command.expectNone(),
    )
  })

  test('a failed save fetches the Columns again and says so', () => {
    story(
      update,
      given(
        modifyFields(roadmapConfig, {
          columnOrder: () => ColumnOrder.Saving(),
        }),
      ),
      message(Message.FailedSaveColumnOrder({ error: ApiError.ServerError() })),
      model(model => {
        expect(RemoteData.isLoadingFor(model.boardDetail, roadmap.id)).toBe(
          true,
        )
        expect(AsyncData.isRefreshing(model.boardDetail.data)).toBe(true)
        expect(model.maybeFailedChange).toEqual(
          Option.some(FailedChange.Reorder()),
        )
      }),
      Command.expectExact(FetchBoard),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo],
        }),
      ),
    )
  })

  test('a move saves only the Positions that changed', () => {
    story(
      update,
      given(
        modifyFields(roadmapConfig, {
          boardDetail: () =>
            RemoteData.loaded(roadmap.id, {
              board: roadmap,
              boardColumns: [toDo, inProgress, done],
            }),
        }),
      ),
      message(
        Message.ClickedMoveColumn({
          columnId: done.column.id,
          direction: 'Left',
        }),
      ),
      Command.expectExact(
        SaveColumnOrder({
          boardId: roadmap.id,
          columnPositions: [
            { columnId: done.column.id, position: 1 },
            { columnId: inProgress.column.id, position: 2 },
          ],
        }),
      ),
      Command.resolve(SaveColumnOrder, Message.SucceededSaveColumnOrder()),
    )
  })
})

const defaultColumnId = (model: Model) =>
  Option.map(
    RemoteData.getData(model.boardDetail),
    ({ board }) => board.default_column_id,
  )

describe('the Default Column', () => {
  const makeInProgressDefault = Message.ClickedMakeDefaultColumn({
    columnId: inProgress.column.id,
  })
  const savingInProgress = modifyFields(roadmapConfig, {
    defaultColumnChange: () =>
      DefaultColumnChange.Saving({ columnId: inProgress.column.id }),
  })

  test('changes once the API has saved it', () => {
    story(
      update,
      given(roadmapConfig),
      message(makeInProgressDefault),
      model(model => {
        expect(model.defaultColumnChange).toEqual(
          DefaultColumnChange.Saving({ columnId: inProgress.column.id }),
        )
        expect(defaultColumnId(model)).toEqual(Option.some(toDo.column.id))
      }),
      Command.expectExact(
        MakeDefaultColumn({
          boardId: roadmap.id,
          columnId: inProgress.column.id,
        }),
      ),
      Command.resolve(
        MakeDefaultColumn,
        Message.SucceededMakeDefaultColumn({
          board: modifyFields(roadmap, {
            default_column_id: () => inProgress.column.id,
          }),
        }),
      ),
      model(model => {
        expect(model.defaultColumnChange).toEqual(DefaultColumnChange.Idle())
        expect(defaultColumnId(model)).toEqual(
          Option.some(inProgress.column.id),
        )
      }),
    )
  })

  test('a failed change keeps the old one, says so and fetches the Board again', () => {
    story(
      update,
      given(savingInProgress),
      message(
        Message.FailedMakeDefaultColumn({
          columnId: inProgress.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(defaultColumnId(model)).toEqual(Option.some(toDo.column.id))
        expect(model.defaultColumnChange).toEqual(DefaultColumnChange.Idle())
        expect(model.maybeFailedChange).toEqual(
          Option.some(
            FailedChange.MakeDefault({ columnName: '"In progress"' }),
          ),
        )
      }),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo, inProgress],
        }),
      ),
    )
  })

  test('the current default and unknown Columns are not sent to the API', () => {
    story(
      update,
      given(roadmapConfig),
      message(Message.ClickedMakeDefaultColumn({ columnId: toDo.column.id })),
      message(Message.ClickedMakeDefaultColumn({ columnId: 'unknown' })),
      Command.expectNone(),
    )
  })

  test('cannot change while it is being saved or a Column is being deleted', () => {
    story(
      update,
      given(savingInProgress),
      message(makeInProgressDefault),
      Command.expectNone(),
    )
    story(
      update,
      given(deletingToDo),
      message(makeInProgressDefault),
      Command.expectNone(),
    )
  })

  test('no Column is deleted while it is being saved', () => {
    story(
      update,
      given(
        modifyFields(savingInProgress, {
          columnAction: () =>
            ColumnAction.ConfirmingDelete({
              columnId: inProgress.column.id,
              destination: TaskDestination.OffBoard(),
            }),
        }),
      ),
      message(Message.ClickedConfirmDeleteColumn()),
      Command.expectNone(),
    )
  })

  test('results for another Board are ignored', () => {
    story(
      update,
      given(savingInProgress),
      message(
        Message.SucceededMakeDefaultColumn({
          board: modifyFields(roadmap, { id: () => 'another-board' }),
        }),
      ),
      message(
        Message.FailedMakeDefaultColumn({
          columnId: 'column-on-another-board',
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(savingInProgress)
      }),
      Command.expectNone(),
    )
  })

  test('deleting it makes the leftmost Column left the default, and moving Columns keeps that', () => {
    story(
      update,
      given(
        modifyFields(deletingToDo, {
          boardDetail: () =>
            RemoteData.loaded(roadmap.id, {
              board: roadmap,
              boardColumns: [toDo, inProgress, done],
            }),
        }),
      ),
      message(
        Message.SucceededDeleteColumn({
          columnId: toDo.column.id,
          destination: TaskDestination.OffBoard(),
        }),
      ),
      message(
        Message.ClickedMoveColumn({
          columnId: inProgress.column.id,
          direction: 'Right',
        }),
      ),
      model(model => {
        expect(columnIds(model)).toEqual([done.column.id, inProgress.column.id])
        expect(defaultColumnId(model)).toEqual(
          Option.some(inProgress.column.id),
        )
      }),
      Command.resolve(SaveColumnOrder, Message.SucceededSaveColumnOrder()),
    )
  })
})

describe('renaming', () => {
  test('an unchanged name closes the form without asking the API', () => {
    story(
      update,
      given(
        withColumnAction(
          ColumnAction.Renaming({
            columnId: toDo.column.id,
            name: ' To do ',
            submission: Submission.Idle(),
          }),
        ),
      ),
      message(Message.SubmittedRenameColumn()),
      model(model => {
        expect(model.columnAction).toEqual(ColumnAction.Idle())
      }),
      Command.expectNone(),
    )
  })

  test('a Column needs a name', () => {
    story(
      update,
      given(
        withColumnAction(
          ColumnAction.Renaming({
            columnId: toDo.column.id,
            name: '  ',
            submission: Submission.Idle(),
          }),
        ),
      ),
      message(Message.SubmittedRenameColumn()),
      Command.expectNone(),
    )
  })
})

describe('deleting', () => {
  test('a Column with no neighbour lets its Tasks leave the Board by default', () => {
    const onlyToDo = modifyFields(init(), {
      boardDetail: () =>
        RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [toDo] }),
    })
    const deleteClick = update(
      onlyToDo,
      Message.ClickedDeleteColumn({ columnId: toDo.column.id }),
    )
    expect(deleteClick.model.columnAction).toEqual(
      ColumnAction.ConfirmingDelete({
        columnId: toDo.column.id,
        destination: TaskDestination.OffBoard(),
      }),
    )
  })

  test('another Column cannot be renamed or deleted while one is being deleted', () => {
    story(
      update,
      given(deletingToDo),
      message(Message.ClickedRenameColumn({ columnId: inProgress.column.id })),
      message(Message.ClickedDeleteColumn({ columnId: inProgress.column.id })),
      model(model => {
        expect(model.columnAction).toEqual(deletingToDo.columnAction)
      }),
      Command.expectNone(),
    )
  })

  test('a failed delete fetches the Columns again and says which one failed', () => {
    story(
      update,
      given(deletingToDo),
      message(
        Message.FailedDeleteColumn({
          columnId: toDo.column.id,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model.maybeFailedChange).toEqual(
          Option.some(FailedChange.Delete({ columnName: '"To do"' })),
        )
        expect(model.columnAction).toEqual(ColumnAction.Idle())
      }),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo],
        }),
      ),
    )
  })
})

describe('board config', () => {
  test('a Column created for another Board is not shown on this one', () => {
    story(
      update,
      given(roadmapConfig),
      message(
        Message.GotNewColumnMessage({
          message: NewColumn.Message.SucceededCreateColumn({
            column: modifyFields(done.column, {
              board_id: () => 'another-board',
            }),
          }),
        }),
      ),
      model(model => {
        expect(columnIds(model)).toEqual([toDo.column.id, inProgress.column.id])
      }),
    )
  })

  test('loading a Board config starts afresh', () => {
    const busyConfig = modifyFields(roadmapConfig, {
      newColumn: () =>
        NewColumn.Model.Open({ name: 'Done', submission: Submission.Idle() }),
      columnAction: () =>
        ColumnAction.ConfirmingDelete({
          columnId: toDo.column.id,
          destination: TaskDestination.OffBoard(),
        }),
      columnOrder: () => ColumnOrder.Saving(),
      defaultColumnChange: () =>
        DefaultColumnChange.Saving({ columnId: inProgress.column.id }),
      maybeFailedChange: () => Option.some(FailedChange.Reorder()),
    })
    const load_ = load(busyConfig, roadmap.id)
    expect(load_.model.newColumn).toEqual(NewColumn.Model.Closed())
    expect(load_.model.columnAction).toEqual(ColumnAction.Idle())
    expect(load_.model.columnOrder).toEqual(ColumnOrder.Saved())
    expect(load_.model.defaultColumnChange).toEqual(DefaultColumnChange.Idle())
    expect(load_.model.maybeFailedChange).toEqual(Option.none())
  })
})
