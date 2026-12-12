import { taggedStruct } from 'foldkit/schema'

import { LoggedOutRoute } from '../../route'
import * as LogIn from './page/logIn'
import * as Register from './page/register'

// MODEL

export const Model = taggedStruct('LoggedOut', {
  route: LoggedOutRoute,
  logInModel: LogIn.Model,
  registerModel: Register.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (route: LoggedOutRoute): Model =>
  Model({
    route,
    logInModel: LogIn.initModel(),
    registerModel: Register.initModel(),
  })
