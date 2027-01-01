import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../api/client'
import { Board, Column } from '../../../api/generated'
import { ColumnDirection } from '../../../domain/board'
import * as BoardDetail from '../boardDetail'
import { TaskDestination } from './model'
import * as NewColumn from './newColumn'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchBoard: {},
  GotBoardDetailMessage: { message: BoardDetail.Message },
  GotNewColumnMessage: { message: NewColumn.Message },
  ClickedDismissFailedChange: {},
  ClickedMoveColumn: { columnId: Schema.String, direction: ColumnDirection },
  SucceededSaveColumnOrder: {},
  FailedSaveColumnOrder: { error: ApiError },
  ClickedMakeDefaultColumn: { columnId: Schema.String },
  SucceededMakeDefaultColumn: { board: Board },
  FailedMakeDefaultColumn: { columnId: Schema.String, error: ApiError },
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
