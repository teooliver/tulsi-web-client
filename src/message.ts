import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'
import { UrlRequest } from 'foldkit/navigation'
import { Url } from 'foldkit/url'

import { AccessToken } from './domain/session'
import { LoggedIn, LoggedOut } from './page'

export const Message = defineMessageUnion({
  ClickedLink: { request: UrlRequest },
  ChangedUrl: { url: Url },
  CompletedNavigateInternal: {},
  CompletedLoadExternal: {},
  SucceededSaveSession: {},
  FailedSaveSession: { error: Schema.String },
  SucceededClearSession: {},
  FailedClearSession: { error: Schema.String },
  CompletedLogError: {},
  GotLoggedOutMessage: { message: LoggedOut.Message },
  GotLoggedInMessage: { message: LoggedIn.Message },
  ExpiredSession: { token: AccessToken },
})
export type Message = typeof Message.Type
