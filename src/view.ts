import { Match } from 'effect'
import { type Document, HtmlBuilder } from 'foldkit/html'

import { Message } from './message'
import { LoggedIn, LoggedOut, Model } from './model'

const title = (model: Model): string =>
  Match.value(model.route).pipe(
    Match.tagsExhaustive({
      Home: () => 'Tulsi',
      Boards: () => 'Boards | Tulsi',
      Board: () => 'Board | Tulsi',
      BoardConfig: () => 'Board config | Tulsi',
      BoardTask: () => 'Task | Tulsi',
      Task: () => 'Task | Tulsi',
      Projects: () => 'Projects | Tulsi',
      LogIn: () => 'Log in | Tulsi',
      Register: () => 'Register | Tulsi',
      NotFound: () => 'Page not found | Tulsi',
    }),
  )

export const view = (model: Model, h: HtmlBuilder<Message>): Document => ({
  title: title(model),
  body: Match.value(model).pipe(
    Match.tagsExhaustive({
      LoggedOut: loggedOutModel =>
        h.submodel({
          slotId: 'logged-out',
          model: loggedOutModel,
          view: LoggedOut.view,
          toParentMessage: message => Message.GotLoggedOutMessage({ message }),
        }),
      LoggedIn: loggedInModel =>
        h.submodel({
          slotId: 'logged-in',
          model: loggedInModel,
          view: LoggedIn.view,
          toParentMessage: message => Message.GotLoggedInMessage({ message }),
        }),
    }),
  ),
})
