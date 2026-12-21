import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../api/client'
import { ProjectDetails } from './model'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchProject: {},
  SucceededFetchProject: {
    projectId: Schema.String,
    projectDetails: ProjectDetails,
  },
  FailedFetchProject: { projectId: Schema.String, error: ApiError },
  CompletedWaitBeforeProjectLoadingNotice: { projectId: Schema.String },
})
export type Message = typeof Message.Type
