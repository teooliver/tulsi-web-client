import { Array, Option } from 'effect'
import {
  Command,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import {
  adaSession,
  done,
  inProgress,
  roadmap,
  toDo,
} from '../../../testing/fixture'
import { Submission } from '../../../ui/submission'
import { BoardDetail } from '../board'
import { FetchBoardConfig, SaveColumnOrder } from './command'
import { Message, OutMessage } from './message'
import {
  ColumnAction,
  ColumnOrder,
  FailedChange,
  type Model,
  TaskDestination,
  init,
} from './model'
import * as NewColumn from './newColumn'
import { update as boardConfigUpdate, load } from './update'

const update = (model: Model, message: Message) =>
  boardConfigUpdate(model, message, adaSession.token)

const roadmapConfig = modifyFields(init(), {
  boardDetail: () =>
    BoardDetail.Loaded({ board: roadmap, boardColumns: [toDo, inProgress] }),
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
  model.boardDetail._tag === 'Loaded'
    ? Array.map(model.boardDetail.boardColumns, ({ column }) => column.id)
    : []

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
        expect(model.boardDetail).toEqual(
          BoardDetail.Loading({ boardId: roadmap.id }),
        )
        expect(model.maybeFailedChange).toEqual(
          Option.some(FailedChange.Reorder()),
        )
      }),
      Command.expectExact(FetchBoardConfig),
      Command.resolve(
        FetchBoardConfig,
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
    )
  })

  test('a rejected Session while saving the order expires the Session', () => {
    story(
      update,
      given(
        modifyFields(roadmapConfig, {
          columnOrder: () => ColumnOrder.Saving(),
        }),
      ),
      message(
        Message.FailedSaveColumnOrder({ error: ApiError.Unauthorized() }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

  test('a move saves only the Positions that changed', () => {
    story(
      update,
      given(
        modifyFields(roadmapConfig, {
          boardDetail: () =>
            BoardDetail.Loaded({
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
          token: adaSession.token,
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

  test('a rejected Session while renaming expires the Session', () => {
    story(
      update,
      given(
        withColumnAction(
          ColumnAction.Renaming({
            columnId: toDo.column.id,
            name: 'Backlog',
            submission: Submission.Submitting(),
          }),
        ),
      ),
      message(
        Message.FailedRenameColumn({
          columnId: toDo.column.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})

describe('deleting', () => {
  test('a Column with no neighbour lets its Tasks leave the Board by default', () => {
    const onlyToDo = modifyFields(init(), {
      boardDetail: () =>
        BoardDetail.Loaded({ board: roadmap, boardColumns: [toDo] }),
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
        FetchBoardConfig,
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
    )
  })

  test('a rejected Session while deleting expires the Session', () => {
    story(
      update,
      given(deletingToDo),
      message(
        Message.FailedDeleteColumn({
          columnId: toDo.column.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})

describe('board config', () => {
  test('a rejected Session while adding a Column expires the Session', () => {
    story(
      update,
      given(roadmapConfig),
      message(
        Message.GotNewColumnMessage({
          message: NewColumn.Message.FailedCreateColumn({
            error: ApiError.Unauthorized(),
          }),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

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

  test('a Board fetched after another was asked for is not shown', () => {
    story(
      update,
      given(load(init(), 'another-board', adaSession.token).model),
      message(
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
      model(model => {
        expect(model.boardDetail).toEqual(
          BoardDetail.Loading({ boardId: 'another-board' }),
        )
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
      maybeFailedChange: () => Option.some(FailedChange.Reorder()),
    })
    const load_ = load(busyConfig, roadmap.id, adaSession.token)
    expect(load_.model.newColumn).toEqual(NewColumn.Model.Closed())
    expect(load_.model.columnAction).toEqual(ColumnAction.Idle())
    expect(load_.model.columnOrder).toEqual(ColumnOrder.Saved())
    expect(load_.model.maybeFailedChange).toEqual(Option.none())
  })
})
