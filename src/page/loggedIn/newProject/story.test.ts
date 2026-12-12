import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { adaSession, launch } from '../../../testing/fixture'
import { Submission } from '../../../ui/submission'
import { CreateProject } from './command'
import { Message, OutMessage } from './message'
import { init, prefixOf } from './model'
import { update as updateNewProject } from './update'

const update = (
  newProject: ReturnType<typeof init>,
  newProjectMessage: Message,
) => updateNewProject(newProject, newProjectMessage, adaSession.token)

const opened = update(init(), Message.ClickedNewProject()).model

describe('new Project', () => {
  test('opening the dialog starts with an empty form', () => {
    story(
      update,
      given(init()),
      message(Message.UpdatedName({ value: 'Left over' })),
      message(Message.ClickedNewProject()),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(model.name).toBe('')
      }),
      Command.expectExact(Dialog.ShowDialog),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
    )
  })

  test('a Project needs a name', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: '   ' })),
      message(Message.SubmittedForm()),
      model(model => {
        expect(model.submission).toEqual(Submission.Idle())
      }),
      Command.expectNone(),
    )
  })

  test('a Project needs a valid Prefix', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: 'Launch' })),
      message(Message.UpdatedPrefix({ value: 'tul' })),
      message(Message.SubmittedForm()),
      model(model => {
        expect(prefixOf(model)).toBe('TUL')
        expect(model.submission).toEqual(Submission.Idle())
      }),
      Command.expectNone(),
    )
  })

  test('the Prefix follows the name until one is typed', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: 'Mobile' })),
      model(model => {
        expect(prefixOf(model)).toBe('MOBI')
      }),
      message(Message.UpdatedName({ value: 'Mobile App' })),
      model(model => {
        expect(prefixOf(model)).toBe('MA')
      }),
      message(Message.UpdatedPrefix({ value: ' app ' })),
      message(Message.UpdatedName({ value: 'Mobile App v2' })),
      model(model => {
        expect(prefixOf(model)).toBe('APP')
      }),
    )
  })

  test('opening the dialog again suggests a Prefix afresh', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedPrefix({ value: 'APP' })),
      message(Message.ClickedNewProject()),
      message(Message.UpdatedName({ value: 'Website' })),
      model(model => {
        expect(prefixOf(model)).toBe('WEBS')
      }),
    )
  })

  test('creating a Project closes the dialog and reports the Project', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: ' Launch ' })),
      message(
        Message.UpdatedDescription({
          value: 'Everything for the first release',
        }),
      ),
      message(Message.SubmittedForm()),
      model(model => {
        expect(model.submission).toEqual(Submission.Submitting())
      }),
      Command.expectExact(
        CreateProject({
          token: adaSession.token,
          name: 'Launch',
          prefix: 'LAUN',
          description: 'Everything for the first release',
        }),
      ),
      Command.resolve(
        CreateProject,
        Message.SucceededCreateProject({ project: launch }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(false)
        expect(model.name).toBe('')
        expect(model.submission).toEqual(Submission.Idle())
      }),
      expectOutMessage(OutMessage.CreatedProject({ project: launch })),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
    )
  })

  test('a failed create keeps the form so it can be sent again', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: 'Launch' })),
      message(Message.SubmittedForm()),
      Command.resolve(
        CreateProject,
        Message.FailedCreateProject({ error: ApiError.ServerError() }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(model.name).toBe('Launch')
        expect(model.submission).toEqual(
          Submission.Failed({ error: ApiError.ServerError() }),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a Project created while no form is submitting leaves the form alone', () => {
    story(
      update,
      given(modifyFields(opened, { name: () => 'Ops' })),
      message(Message.SucceededCreateProject({ project: launch })),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(model.name).toBe('Ops')
      }),
      expectOutMessage(OutMessage.CreatedProject({ project: launch })),
    )
  })

  test('a failed create while no form is submitting leaves the form alone', () => {
    story(
      update,
      given(opened),
      message(Message.FailedCreateProject({ error: ApiError.ServerError() })),
      model(model => {
        expect(model.submission).toEqual(Submission.Idle())
      }),
      expectNoOutMessage(),
    )
  })
})
