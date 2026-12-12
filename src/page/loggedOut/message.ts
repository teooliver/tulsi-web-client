import { defineMessageUnion } from 'foldkit/message'

import { Session } from '../../domain/session'
import * as LogIn from './page/logIn'
import * as Register from './page/register'

// MESSAGE

export const Message = defineMessageUnion({
  GotLogInMessage: { message: LogIn.Message },
  GotRegisterMessage: { message: Register.Message },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  SucceededAuthentication: { session: Session },
})
export type OutMessage = typeof OutMessage.Type
