import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../../api/client'
import { Column } from '../../../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedAddColumn: {},
  CancelledNewColumn: {},
  UpdatedName: { value: Schema.String },
  SubmittedForm: {},
  SucceededCreateColumn: { column: Column },
  FailedCreateColumn: { error: ApiError },
  CompletedFocusNameInput: {},
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  CreatedColumn: { column: Column },
  ExpiredSession: {},
})
export type OutMessage = typeof OutMessage.Type
