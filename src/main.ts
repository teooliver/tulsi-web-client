import { type Runtime } from 'foldkit'
import { type Url } from 'foldkit/url'

import { type Api } from './api/client'
import { ForgetStoredSession, RestoreSession } from './command'
import { type Message } from './message'
import { type Model, Restoring } from './model'
import { urlToAppRoute } from './route'
import { type UpdateReturn } from './update'

// INIT

/**
 * The access token lives only in memory, so every page load starts without
 * one. The refresh cookie decides whether the User still has a Session; until
 * the API answers, the app shows that it is loading.
 */
export const init: Runtime.RoutingApplicationInit<Model, Message, void, Api> = (
  url: Url,
): UpdateReturn => ({
  model: Restoring({ route: urlToAppRoute(url) }),
  commands: [ForgetStoredSession(), RestoreSession()],
})
