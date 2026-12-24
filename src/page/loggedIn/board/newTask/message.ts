import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Combobox, Dialog } from '@foldkit/ui'

import { ApiError } from '../../../../api/client'
import { Project, Task } from '../../../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedNewTask: { columnId: Schema.String },
  CompletedFocusNewTaskButton: { columnId: Schema.String },
  GotDrawerMessage: { message: Dialog.Message },
  UpdatedTitle: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SelectedColumn: { columnId: Schema.String },
  UpdatedEstimate: { value: Schema.String },
  GotProjectPickerMessage: { message: Combobox.Message },
  ClickedRetryFetchProjects: {},
  SubmittedForm: {},
  SucceededFetchProjects: { projects: Schema.Array(Project) },
  FailedFetchProjects: { error: ApiError },
  SucceededCreateTask: { columnId: Schema.String, task: Task },
  FailedCreateTask: { error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  CreatedTask: { columnId: Schema.String, task: Task },
})
export type OutMessage = typeof OutMessage.Type
