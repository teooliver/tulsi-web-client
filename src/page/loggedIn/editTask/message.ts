import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Combobox, Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Project, Task } from '../../../api/generated'
import { Choices, FailedLabelChange } from './model'

// MESSAGE

export const Message = defineMessageUnion({
  CompletedFocusEditButton: {
    task: Task,
    labelIds: Schema.Array(Schema.String),
  },
  GotDrawerMessage: { message: Dialog.Message },
  UpdatedTitle: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  GotProjectPickerMessage: { message: Combobox.Message },
  SelectedAssignee: { maybeUserId: Schema.Option(Schema.String) },
  SelectedColumn: { columnId: Schema.String },
  UpdatedEstimate: { value: Schema.String },
  ToggledLabel: { labelId: Schema.String, isChecked: Schema.Boolean },
  ClickedRetryFetchProjects: {},
  ClickedRetryFetchChoices: {},
  SubmittedForm: {},
  ClickedCancel: {},
  ClickedKeepEditing: {},
  ClickedDiscardChanges: {},
  CompletedFocusKeepEditing: {},
  CompletedFocusCancelButton: {},
  SucceededFetchProjects: { projects: Schema.Array(Project) },
  FailedFetchProjects: { error: ApiError },
  SucceededFetchChoices: { choices: Choices },
  FailedFetchChoices: { error: ApiError },
  SucceededSaveTask: { taskId: Schema.String, maybeTask: Schema.Option(Task) },
  PartlyFailedSaveTask: {
    taskId: Schema.String,
    maybeTask: Schema.Option(Task),
    failedLabelChanges: Schema.Array(FailedLabelChange),
  },
  FailedSaveTask: { taskId: Schema.String, error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

/**
 * A save changed the Task. `maybeTask` is the Task as saved, or none when only
 * its Labels changed.
 */
export const OutMessage = defineMessageUnion({
  SavedTask: { taskId: Schema.String, maybeTask: Schema.Option(Task) },
})
export type OutMessage = typeof OutMessage.Type
