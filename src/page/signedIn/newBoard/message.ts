import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Board } from '../../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedNewBoard: {},
  GotDialogMessage: { message: Dialog.Message },
  UpdatedName: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SubmittedForm: {},
  SucceededCreateBoard: { board: Board },
  FailedCreateBoard: { error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  CreatedBoard: { board: Board },
  ExpiredSession: {},
})
export type OutMessage = typeof OutMessage.Type
