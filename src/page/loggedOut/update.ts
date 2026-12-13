import { Option } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../api/client'
import { Message, OutMessage } from './message'
import { Model } from './model'
import * as LogIn from './page/logIn'
import * as Register from './page/register'

const foldLogIn = Update.foldChild({
  update: LogIn.update,
  read: (model: Model) => Option.some(model.logInModel),
  write: (model, nextLogInModel) =>
    modifyFields(model, { logInModel: () => nextLogInModel }),
  toParentMessage: message => Message.GotLogInMessage({ message }),
  toParentOutMessage: LogIn.OutMessage.match<OutMessage>({
    SucceededLogIn: ({ session }) =>
      OutMessage.SucceededAuthentication({ session }),
  }),
})

const foldRegister = Update.foldChild({
  update: Register.update,
  read: (model: Model) => Option.some(model.registerModel),
  write: (model, nextRegisterModel) =>
    modifyFields(model, { registerModel: () => nextRegisterModel }),
  toParentMessage: message => Message.GotRegisterMessage({ message }),
  toParentOutMessage: Register.OutMessage.match<OutMessage>({
    SucceededRegister: ({ session }) =>
      OutMessage.SucceededAuthentication({ session }),
  }),
})

export const update = (model: Model, message: Message) =>
  Message.match<Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>>(
    message,
    {
      GotLogInMessage: ({ message }) => foldLogIn(model, message),
      GotRegisterMessage: ({ message }) => foldRegister(model, message),
    },
  )
