import { Schema } from 'effect'

import { User } from '../api/generated'

/** The logged-in User. The access token that goes with it is kept by the API
 * client (`src/api/client.ts`), never in the Model. */
export const Session = Schema.Struct({ user: User })
export type Session = typeof Session.Type

export const makeSession = (user: User): Session => ({ user })
