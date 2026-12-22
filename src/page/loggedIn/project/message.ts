import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../api/client'
import { PageNumber } from '../../../domain/paging'
import { ProjectDetails } from './model'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedRetryFetchProject: {},
  SucceededFetchProject: {
    projectId: Schema.String,
    projectDetails: ProjectDetails,
  },
  FailedFetchProject: {
    projectId: Schema.String,
    search: Schema.String,
    page: PageNumber,
    error: ApiError,
  },
  CompletedWaitBeforeProjectLoadingNotice: { projectId: Schema.String },
  UpdatedSearch: { value: Schema.String },
  CompletedWaitBeforeSearch: {
    projectId: Schema.String,
    searchText: Schema.String,
  },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  /** The link should name this search, which loads its first page. */
  ChangedSearch: { projectId: Schema.String, search: Schema.String },
})
export type OutMessage = typeof OutMessage.Type
