import { Match } from 'effect'
import { type Document, Html, HtmlBuilder } from 'foldkit/html'

import { Message } from './message'
import { LoggedIn, LoggedOut, Model, type Restoring } from './model'
import { homeStyles, homeView } from './page/home'
import styles from './view.module.css'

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
      Project: () => 'Project | Tulsi',
      LogIn: () => 'Log in | Tulsi',
      Register: () => 'Register | Tulsi',
      NotFound: () => 'Page not found | Tulsi',
    }),
  )

/** Home is the same for everyone, so a page load on `/` shows it at once and
 * only its links wait for the API. Other pages show that they are loading. */
const restoringView = (restoring: Restoring, h: HtmlBuilder<Message>): Html =>
  restoring.route._tag === 'Home'
    ? homeView(
        {
          placement: 'Page',
          actions: h.p(
            [
              h.Class(`${homeStyles.actions} ${homeStyles.loading}`),
              h.Role('status'),
            ],
            ['Loading…'],
          ),
        },
        h,
      )
    : h.p([h.Class(styles.restoring), h.Role('status')], ['Loading…'])

export const view = (model: Model, h: HtmlBuilder<Message>): Document => ({
  title: title(model),
  body: Match.value(model).pipe(
    Match.tagsExhaustive({
      /** Shown instead of the Log in page until the API says whether the User
       * has a Session, so it never flashes for one who does. */
      Restoring: restoring => restoringView(restoring, h),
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
