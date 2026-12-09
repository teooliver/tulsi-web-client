import { Option, Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { idle } from '../../../ui/remoteData'
import { Submission, canSubmitWith } from '../../../ui/submission'
import { BoardDetail } from '../board'
import * as NewColumn from './newColumn'

// MODEL

export const CANCEL_DELETE_COLUMN_ID = 'cancel-delete-column'
export const RENAME_INPUT_ID = 'rename-column-name'

/** Where a deleted Column's Tasks go. */
export const TaskDestination = defineTaggedUnion({
  Column: { columnId: Schema.String },
  OffBoard: {},
})
export type TaskDestination = typeof TaskDestination.Type

/** What is being done to one Column of the Board. One at a time. */
export const ColumnAction = defineTaggedUnion({
  Idle: {},
  Renaming: {
    columnId: Schema.String,
    name: Schema.String,
    submission: Submission,
  },
  ConfirmingDelete: { columnId: Schema.String, destination: TaskDestination },
  Deleting: { columnId: Schema.String, destination: TaskDestination },
})
export type ColumnAction = typeof ColumnAction.Type

/** A rename can be sent once it has a name and is not already sending. */
export const canSubmitRename = (
  renaming: typeof ColumnAction.Renaming.Type,
): boolean => canSubmitWith(renaming.submission, [renaming.name])

export const ColumnOrder = defineTaggedUnion({
  Saved: {},
  Saving: {},
})
export type ColumnOrder = typeof ColumnOrder.Type

/**
 * A change that took several requests and failed part way. The Columns are
 * fetched again afterwards, so the page shows what the API holds.
 */
export const FailedChange = defineTaggedUnion({
  Reorder: {},
  Delete: { columnName: Schema.String },
})
export type FailedChange = typeof FailedChange.Type

export const Model = Schema.Struct({
  boardDetail: BoardDetail,
  newColumn: NewColumn.Model,
  columnAction: ColumnAction,
  columnOrder: ColumnOrder,
  maybeFailedChange: Schema.Option(FailedChange),
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    boardDetail: idle(),
    newColumn: NewColumn.init(),
    columnAction: ColumnAction.Idle(),
    columnOrder: ColumnOrder.Saved(),
    maybeFailedChange: Option.none(),
  })
