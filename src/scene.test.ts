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
      given(Restoring({ route: AppRoute.Boards() })),
      expect(role('status')).toHaveText('Loading…'),
      expect(role('heading', { name: 'Log in' })).not.toExist(),
    )
  })

  test('a page load on Home explains Tulsi while the API answers', () => {
    scene(
      { update, view },
      given(Restoring({ route: AppRoute.Home() })),
      expect(role('heading', { name: 'Tulsi', level: 1 })).toExist(),
      expect(role('status')).toHaveText('Loading…'),
      expect(role('link', { name: 'Log in' })).not.toExist(),
    )
  })

  test('a visitor without a Session sees Home, with links to Log in and Register', () => {
    scene(
      { update, view },
      given(LoggedOut.init(AppRoute.Home())),
      expect(role('heading', { name: 'Tulsi', level: 1 })).toExist(),
      expect(text(/task management tool/)).toExist(),
      expect(text(/Users included, is deleted every night/)).toExist(),
      expect(role('link', { name: 'Log in' })).toHaveAttr('href', '/log-in'),
      expect(role('link', { name: 'Register' })).toHaveAttr(
        'href',
        '/register',
      ),
      expect(role('link', { name: 'tulsi-web-client' })).toHaveAttr(
        'href',
        'https://github.com/teooliver/tulsi-web-client',
      ),
    )
  })

  test('a logged-in User sees the same Home, welcomed, with a link to their Boards', () => {
    scene(
      { update, view },
      given(LoggedIn.init(AppRoute.Home(), adaSession)),
      expect(text('Welcome, Ada.')).toExist(),
      expect(role('heading', { name: 'Tulsi', level: 1 })).toExist(),
      expect(role('link', { name: 'Go to your Boards' })).toHaveAttr(
        'href',
        '/boards',
      ),
      expect(role('link', { name: 'Log in' })).not.toExist(),
      expect(role('link', { name: 'Register' })).not.toExist(),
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
      expect(text('Welcome, Ada.')).toExist(),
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
