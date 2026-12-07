import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../../api/client'
import { Task } from '../../../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedAddTask: { columnId: Schema.String },
  CancelledNewTask: {},
  UpdatedTitle: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SubmittedForm: {},
  SucceededCreateTask: { columnId: Schema.String, task: Task },
  FailedCreateTask: { columnId: Schema.String, error: ApiError },
  CompletedFocusTitleInput: {},
  CompletedFocusAddTaskButton: {},
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  CreatedTask: { columnId: Schema.String, task: Task },
  ExpiredSession: {},
})
export type OutMessage = typeof OutMessage.Type
