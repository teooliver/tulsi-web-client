import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Project } from '../../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  GotDialogMessage: { message: Dialog.Message },
  UpdatedName: { value: Schema.String },
  UpdatedPrefix: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SucceededCheckTasks: { projectId: Schema.String, hasTasks: Schema.Boolean },
  FailedCheckTasks: { projectId: Schema.String, error: ApiError },
  SubmittedForm: {},
  SucceededUpdateProject: { project: Project },
  FailedUpdateProject: { projectId: Schema.String, error: ApiError },
  ClickedDeleteProject: {},
  ClickedCancelDelete: {},
  ClickedConfirmDelete: {},
  SucceededDeleteProject: { projectId: Schema.String },
  FailedDeleteProject: { projectId: Schema.String, error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  SavedProject: { project: Project },
  DeletedProject: { projectId: Schema.String },
})
export type OutMessage = typeof OutMessage.Type
