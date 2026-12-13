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

import { LogOut, RedirectToHome, RedirectToLogIn } from './command'
import { Message } from './message'
import { LoggedIn, LoggedOut, Restoring } from './model'
import { LogIn, Message as LogInMessage } from './page/loggedOut/page/logIn'
import { AppRoute } from './route'
import { adaSession } from './testing/fixture'
import { update } from './update'
import { view } from './view'

describe('session flow', () => {
  test('a page load shows that it is loading, not Log in, until the API answers', () => {
    scene(
      { update, view },
      given(Restoring({ route: AppRoute.Home() })),
      expect(role('status')).toHaveText('Loading…'),
      expect(role('heading', { name: 'Log in' })).not.toExist(),
    )
  })

  test('logging in lands on Home', () => {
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
      Command.resolve(RedirectToHome, Message.CompletedNavigateInternal()),
      expect(role('heading', { name: 'Welcome, Ada.' })).toExist(),
      expect(text('Logged in as ada@example.com')).toExist(),
    )
  })

  test('logging out returns to Log in', () => {
    scene(
      { update, view },
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      click(role('button', { name: 'Log out' })),
      Command.expectExact(LogOut, RedirectToLogIn),
      Command.resolveAll(
        [LogOut, Message.CompletedLogOut()],
        [RedirectToLogIn, Message.CompletedNavigateInternal()],
      ),
      expect(role('heading', { name: 'Log in' })).toExist(),
    )
  })
})
