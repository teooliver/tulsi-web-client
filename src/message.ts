import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'
import { UrlRequest } from 'foldkit/navigation'
import { Url } from 'foldkit/url'

import { ApiError } from './api/client'
import { Session } from './domain/session'
import { LoggedIn, LoggedOut } from './page'

export const Message = defineMessageUnion({
  ClickedLink: { request: UrlRequest },
  ChangedUrl: { url: Url },
  CompletedNavigateInternal: {},
  CompletedLoadExternal: {},
  SucceededRestoreSession: { session: Session },
  FailedRestoreSession: { error: ApiError },
  CompletedLogOut: {},
  FailedLogOut: { error: ApiError },
  SucceededForgetStoredSession: {},
  FailedForgetStoredSession: { error: Schema.String },
  CompletedLogError: {},
  GotLoggedOutMessage: { message: LoggedOut.Message },
  GotLoggedInMessage: { message: LoggedIn.Message },
  ExpiredSession: {},
})
export type Message = typeof Message.Type
