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
import {
  adaSession,
  inProgress,
  toDo,
  writeSpec,
} from '../../../../testing/fixture'
import { Submission } from '../../../../ui/submission'
import { CreateTask, FocusAddTaskButton, FocusTitleInput } from './command'
import { Message, OutMessage } from './message'
import { Model, init } from './model'
import { update as updateNewTask } from './update'

const update = (newTask: Model, newTaskMessage: Message) =>
  updateNewTask(newTask, newTaskMessage, adaSession.token)

const openIn = (
  columnId: string,
  title: string,
  description = '',
  submission: Submission = Submission.Idle(),
): Model => Model.Open({ columnId, title, description, submission })

const submittingInToDo = openIn(
  toDo.column.id,
  'Write the spec',
  '',
  Submission.Submitting(),
)

describe('new Task', () => {
  test('opening the form in a Column focuses its title', () => {
    story(
      update,
      given(init()),
      message(Message.ClickedAddTask({ columnId: toDo.column.id })),
      model(model => {
        expect(model).toEqual(openIn(toDo.column.id, ''))
      }),
      Command.expectExact(FocusTitleInput),
      Command.resolve(FocusTitleInput, Message.CompletedFocusTitleInput()),
    )
  })

  test('opening the form in another Column starts it afresh there', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Half written')),
      message(Message.ClickedAddTask({ columnId: inProgress.column.id })),
      model(model => {
        expect(model).toEqual(openIn(inProgress.column.id, ''))
      }),
      Command.resolve(FocusTitleInput, Message.CompletedFocusTitleInput()),
    )
  })

  test('a Task needs a title', () => {
    story(
      update,
      given(openIn(toDo.column.id, '  ', 'Only a description')),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('a new Task goes into its Column, and the form closes', () => {
    story(
      update,
      given(openIn(toDo.column.id, ' Write the spec ', ' Agree on scope ')),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          token: adaSession.token,
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: 'Agree on scope',
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      expectOutMessage(
        OutMessage.CreatedTask({ columnId: toDo.column.id, task: writeSpec }),
      ),
      Command.expectExact(FocusAddTaskButton({ columnId: toDo.column.id })),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('an empty description is sent as no description', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Write the spec', '   ')),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          token: adaSession.token,
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: null,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('a failed create keeps what was typed so it can be sent again', () => {
    story(
      update,
      given(submittingInToDo),
      message(
        Message.FailedCreateTask({
          columnId: toDo.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(
          openIn(
            toDo.column.id,
            'Write the spec',
            '',
            Submission.Failed({ error: ApiError.ServerError() }),
          ),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a failure for a form since moved to another Column is ignored', () => {
    const submittingInProgress = openIn(
      inProgress.column.id,
      'Build the sidebar',
      '',
      Submission.Submitting(),
    )
    story(
      update,
      given(submittingInProgress),
      message(
        Message.FailedCreateTask({
          columnId: toDo.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(submittingInProgress)
      }),
    )
  })

  test('a rejected Session expires the Session', () => {
    story(
      update,
      given(submittingInToDo),
      message(
        Message.FailedCreateTask({
          columnId: toDo.column.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

  test('cancelling closes the form', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Write the spec')),
      message(Message.CancelledNewTask()),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      Command.expectExact(FocusAddTaskButton({ columnId: toDo.column.id })),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('a Task created after the form was closed is still reported', () => {
    story(
      update,
      given(init()),
      message(
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      expectOutMessage(
        OutMessage.CreatedTask({ columnId: toDo.column.id, task: writeSpec }),
      ),
    )
  })
})
