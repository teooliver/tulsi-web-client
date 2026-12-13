import { Schema } from 'effect'
import { taggedStruct } from 'foldkit/schema'

import { LoggedIn, LoggedOut } from './page'
import { AppRoute } from './route'

/** While the first refresh is in flight, so it is not yet known whether the
 * User has a Session. Keeps the route they asked for. */
export const Restoring = taggedStruct('Restoring', { route: AppRoute })
export type Restoring = typeof Restoring.Type

export const Model = Schema.Union([Restoring, LoggedOut.Model, LoggedIn.Model])
export type Model = typeof Model.Type

export { LoggedIn, LoggedOut }
