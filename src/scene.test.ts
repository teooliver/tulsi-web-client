import {
  Command,
  click,
  expect,
  given,
  label,
  role,
  scene,
  submit,
  text,
  type,
} from 'foldkit/scene'
import { describe, test } from 'vitest'

import {
  ClearSession,
  RedirectToHome,
  RedirectToLogIn,
  SaveSession,
} from './command'
import { Message } from './message'
import { LoggedIn, LoggedOut } from './model'
import { LogIn, Message as LogInMessage } from './page/loggedOut/page/logIn'
import { AppRoute } from './route'
import { adaSession } from './testing/fixture'
import { update } from './update'
import { view } from './view'

describe('session flow', () => {
  test('logging in saves the Session and lands on Home', () => {
    scene(
      { update, view },
      given(LoggedOut.init(AppRoute.LogIn())),
      type(label('Email'), 'ada@example.com'),
      type(label('Password'), 'secret'),
      submit(role('form')),
      Command.resolve(
        LogIn,
        LogInMessage.SucceededLogIn({ session: adaSession }),
      ),
      Command.expectExact(SaveSession, RedirectToHome),
      Command.resolveAll(
        [SaveSession, Message.SucceededSaveSession()],
        [RedirectToHome, Message.CompletedNavigateInternal()],
      ),
      expect(role('heading', { name: 'Welcome, Ada.' })).toExist(),
      expect(text('Logged in as ada@example.com')).toExist(),
    )
  })

  test('logging out clears the Session and returns to log in', () => {
    scene(
      { update, view },
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      click(role('button', { name: 'Log out' })),
      Command.expectExact(ClearSession, RedirectToLogIn),
      Command.resolveAll(
        [ClearSession, Message.SucceededClearSession()],
        [RedirectToLogIn, Message.CompletedNavigateInternal()],
      ),
      expect(role('heading', { name: 'Log in' })).toExist(),
    )
  })
})
