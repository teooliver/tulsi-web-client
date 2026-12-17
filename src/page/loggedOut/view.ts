import { Match } from 'effect'
import { Submodel } from 'foldkit'

import { logInRouter, registerRouter } from '../../route'
import { homeStyles, homeView } from '../home'
import { notFoundView } from '../notFound'
import { Message } from './message'
import { Model } from './model'
import * as LogIn from './page/logIn'
import * as Register from './page/register'

export const view = Submodel.defineView<Model, Message>((model, h) =>
  Match.value(model.route).pipe(
    Match.tagsExhaustive({
      Home: () =>
        homeView(
          {
            placement: 'Page',
            actions: h.div(
              [h.Class(homeStyles.actions)],
              [
                h.a(
                  [h.Href(logInRouter()), h.Class(homeStyles.primaryAction)],
                  ['Log in'],
                ),
                h.a(
                  [
                    h.Href(registerRouter()),
                    h.Class(homeStyles.secondaryAction),
                  ],
                  ['Register'],
                ),
              ],
            ),
          },
          h,
        ),
      LogIn: () =>
        h.submodel({
          slotId: 'log-in',
          model: model.logInModel,
          view: LogIn.view,
          toParentMessage: message => Message.GotLogInMessage({ message }),
        }),
      Register: () =>
        h.submodel({
          slotId: 'register',
          model: model.registerModel,
          view: Register.view,
          toParentMessage: message => Message.GotRegisterMessage({ message }),
        }),
      NotFound: ({ path }) =>
        notFoundView(path, logInRouter(), 'Go to log in', h),
    }),
  ),
)
