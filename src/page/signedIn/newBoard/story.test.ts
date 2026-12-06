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
import { adaSession, roadmap } from '../../../testing/fixture'
import { Submission } from '../../../ui/submission'
import { CreateBoard } from './command'
import { Message, OutMessage } from './message'
import { init } from './model'
import { update as updateNewBoard } from './update'

const update = (newBoard: ReturnType<typeof init>, newBoardMessage: Message) =>
  updateNewBoard(newBoard, newBoardMessage, adaSession.token)

const opened = update(init(), Message.ClickedNewBoard()).model

describe('new Board', () => {
  test('opening the dialog starts with an empty form', () => {
    story(
      update,
      given(init()),
      message(Message.UpdatedName({ value: 'Left over' })),
      message(Message.ClickedNewBoard()),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(model.name).toBe('')
      }),
      Command.expectExact(Dialog.ShowDialog),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
    )
  })

  test('a Board needs a name', () => {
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

  test('creating a Board closes the dialog and reports the Board', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: ' Roadmap ' })),
      message(
        Message.UpdatedDescription({ value: 'What we are building next' }),
      ),
      message(Message.SubmittedForm()),
      model(model => {
        expect(model.submission).toEqual(Submission.Submitting())
      }),
      Command.expectExact(
        CreateBoard({
          token: adaSession.token,
          name: 'Roadmap',
          description: 'What we are building next',
        }),
      ),
      Command.resolve(
        CreateBoard,
        Message.SucceededCreateBoard({ board: roadmap }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(false)
        expect(model.name).toBe('')
        expect(model.submission).toEqual(Submission.Idle())
      }),
      expectOutMessage(OutMessage.CreatedBoard({ board: roadmap })),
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
      message(Message.UpdatedName({ value: 'Roadmap' })),
      message(Message.SubmittedForm()),
      Command.resolve(
        CreateBoard,
        Message.FailedCreateBoard({ error: ApiError.ServerError() }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(model.name).toBe('Roadmap')
        expect(model.submission).toEqual(
          Submission.Failed({ error: ApiError.ServerError() }),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a rejected Session expires the Session', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedName({ value: 'Roadmap' })),
      message(Message.SubmittedForm()),
      Command.resolve(
        CreateBoard,
        Message.FailedCreateBoard({ error: ApiError.Unauthorized() }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

  test('a Board created while no form is submitting leaves the form alone', () => {
    story(
      update,
      given(modifyFields(opened, { name: () => 'Ops' })),
      message(Message.SucceededCreateBoard({ board: roadmap })),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(model.name).toBe('Ops')
      }),
      expectOutMessage(OutMessage.CreatedBoard({ board: roadmap })),
    )
  })

  test('a failed create while no form is submitting leaves the form alone', () => {
    story(
      update,
      given(opened),
      message(Message.FailedCreateBoard({ error: ApiError.ServerError() })),
      model(model => {
        expect(model.submission).toEqual(Submission.Idle())
      }),
      expectNoOutMessage(),
    )
  })
})
