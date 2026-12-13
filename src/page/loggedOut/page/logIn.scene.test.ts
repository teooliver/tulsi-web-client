import {
  Command,
  expect,
  given,
  label,
  role,
  scene,
  submit,
  type,
} from 'foldkit/scene'
import { describe, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { LogIn, Message, initModel, update, view } from './logIn'

const logInButton = role('button', { name: 'Log in' })

describe('log in', () => {
  test('the button is disabled until both fields are filled in', () => {
    scene(
      { update, view },
      given(initModel()),
      expect(logInButton).toBeDisabled(),
      type(label('Email'), 'ada@example.com'),
      expect(logInButton).toBeDisabled(),
      type(label('Password'), 'secret'),
      expect(logInButton).toBeEnabled(),
    )
  })

  test('wrong credentials show an error', () => {
    scene(
      { update, view },
      given(initModel()),
      type(label('Email'), 'ada@example.com'),
      type(label('Password'), 'wrong'),
      submit(role('form')),
      expect(role('button', { name: 'Logging in…' })).toBeDisabled(),
      Command.resolve(
        LogIn,
        Message.FailedLogIn({ error: ApiError.Unauthorized() }),
      ),
      expect(role('alert')).toHaveText('Incorrect email or password.'),
      expect(logInButton).toBeEnabled(),
    )
  })

  test('an unreachable API shows a connection error', () => {
    scene(
      { update, view },
      given(initModel()),
      type(label('Email'), 'ada@example.com'),
      type(label('Password'), 'secret'),
      submit(role('form')),
      Command.resolve(
        LogIn,
        Message.FailedLogIn({ error: ApiError.NetworkError() }),
      ),
      expect(role('alert')).toHaveText(
        "Can't reach Tulsi right now. Check your connection and try again.",
      ),
    )
  })
})
