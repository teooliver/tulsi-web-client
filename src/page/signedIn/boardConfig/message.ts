import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../api/client'
import { Board, Column } from '../../../api/generated'
import { BoardColumn, ColumnDirection } from '../../../domain/board'
import { TaskDestination } from './model'
import * as NewColumn from './newColumn'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchBoard: {},
  SucceededFetchBoard: {
    board: Board,
    boardColumns: Schema.Array(BoardColumn),
  },
  FailedFetchBoard: { boardId: Schema.String, error: ApiError },
  GotNewColumnMessage: { message: NewColumn.Message },
  ClickedDismissFailedChange: {},
  ClickedMoveColumn: { columnId: Schema.String, direction: ColumnDirection },
  SucceededSaveColumnOrder: {},
  FailedSaveColumnOrder: { error: ApiError },
  ClickedRenameColumn: { columnId: Schema.String },
  UpdatedColumnName: { value: Schema.String },
  SubmittedRenameColumn: {},
  CancelledRenameColumn: {},
  CompletedFocusRenameInput: {},
  SucceededRenameColumn: { column: Column },
  FailedRenameColumn: { columnId: Schema.String, error: ApiError },
  ClickedDeleteColumn: { columnId: Schema.String },
  SelectedTaskDestination: { destination: TaskDestination },
  ClickedConfirmDeleteColumn: {},
  ClickedCancelDeleteColumn: {},
  CompletedFocusCancelDeleteColumn: {},
  SucceededDeleteColumn: {
    columnId: Schema.String,
    destination: TaskDestination,
  },
  FailedDeleteColumn: { columnId: Schema.String, error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  ExpiredSession: {},
})
export type OutMessage = typeof OutMessage.Type
