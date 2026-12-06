import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../../api/client'
import { adaSession, done, roadmap } from '../../../../testing/fixture'
import { Submission } from '../../../../ui/submission'
import { CreateColumn, FocusNameInput } from './command'
import { Message, OutMessage } from './message'
import { Model, init } from './model'
import { type Placement, update as updateNewColumn } from './update'

const placement: Placement = {
  token: adaSession.token,
  boardId: roadmap.id,
  position: 2,
}

const update = (newColumn: Model, newColumnMessage: Message) =>
  updateNewColumn(newColumn, newColumnMessage, placement)

const openWith = (name: string): Model =>
  Model.Open({ name, submission: Submission.Idle() })

const submitting = Model.Open({
  name: 'Done',
  submission: Submission.Submitting(),
})

describe('new Column', () => {
  test('opening the form focuses its name', () => {
    story(
      update,
      given(init()),
      message(Message.ClickedAddColumn()),
      model(model => {
        expect(model).toEqual(openWith(''))
      }),
      Command.expectExact(FocusNameInput),
      Command.resolve(FocusNameInput, Message.CompletedFocusNameInput()),
    )
  })

  test('a Column needs a name', () => {
    story(
      update,
      given(openWith('  ')),
      message(Message.SubmittedForm()),
      model(model => {
        expect(model).toEqual(openWith('  '))
      }),
      Command.expectNone(),
    )
  })

  test('a new Column goes after the last Column, ready for the next one', () => {
    story(
      update,
      given(openWith(' Done ')),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateColumn({
          token: adaSession.token,
          boardId: roadmap.id,
          name: 'Done',
          position: 2,
        }),
      ),
      Command.resolve(
        CreateColumn,
        Message.SucceededCreateColumn({ column: done.column }),
      ),
      model(model => {
        expect(model).toEqual(openWith(''))
      }),
      expectOutMessage(OutMessage.CreatedColumn({ column: done.column })),
      Command.resolve(FocusNameInput, Message.CompletedFocusNameInput()),
    )
  })

  test('a failed create keeps the name so it can be sent again', () => {
    story(
      update,
      given(submitting),
      message(Message.FailedCreateColumn({ error: ApiError.ServerError() })),
      model(model => {
        expect(model).toEqual(
          Model.Open({
            name: 'Done',
            submission: Submission.Failed({ error: ApiError.ServerError() }),
          }),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a rejected Session expires the Session', () => {
    story(
      update,
      given(submitting),
      message(Message.FailedCreateColumn({ error: ApiError.Unauthorized() })),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

  test('cancelling closes the form', () => {
    story(
      update,
      given(openWith('Done')),
      message(Message.CancelledNewColumn()),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
    )
  })

  test('a Column created after the form was closed is still reported', () => {
    story(
      update,
      given(init()),
      message(Message.SucceededCreateColumn({ column: done.column })),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      expectOutMessage(OutMessage.CreatedColumn({ column: done.column })),
    )
  })
})
