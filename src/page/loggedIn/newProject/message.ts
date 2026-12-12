import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Project } from '../../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedNewProject: {},
  GotDialogMessage: { message: Dialog.Message },
  UpdatedName: { value: Schema.String },
  UpdatedPrefix: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SubmittedForm: {},
  SucceededCreateProject: { project: Project },
  FailedCreateProject: { error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  CreatedProject: { project: Project },
})
export type OutMessage = typeof OutMessage.Type
