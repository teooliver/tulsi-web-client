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

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { adaSession, launch } from '../../../testing/fixture'
import { Submission } from '../../../ui/submission'
import { CheckTasks, DeleteProject, UpdateProject } from './command'
import { Message, OutMessage } from './message'
import {
  Form,
  Mode,
  type Model,
  type OpenForm,
  TasksCheck,
  init,
} from './model'
import { open, update as updateEditProject } from './update'

const update = (editProject: Model, editProjectMessage: Message) =>
  updateEditProject(editProject, editProjectMessage, adaSession.token)

const opened = open(init(), launch, adaSession.token).model

const openForm = (model: Model): OpenForm => {
  const { form } = model
  if (form._tag !== 'Open') {
    throw new Error('Expected the form to be open')
  }
  return form
}

const checked = (hasTasks: boolean) =>
  message(Message.SucceededCheckTasks({ projectId: launch.id, hasTasks }))

const renamedLaunch = { ...launch, name: 'Launch v1', prefix: 'LV1' }

describe('edit Project', () => {
  test('opening starts from the Project and checks whether it has Tasks', () => {
    const openLaunch = open(init(), launch, adaSession.token)
    expect(openLaunch.model.dialog.isOpen).toBe(true)
    expect(openForm(openLaunch.model)).toMatchObject({
      name: 'Launch',
      prefix: 'LNCH',
      description: 'Everything for the first release',
      tasksCheck: TasksCheck.Loading(),
    })
    expect(openLaunch.commands?.map(({ name }) => name)).toEqual([
      Dialog.ShowDialog.name,
      CheckTasks.name,
    ])
    expect(openLaunch.commands?.[1]?.args).toEqual({
      token: adaSession.token,
      projectId: launch.id,
    })
  })

  test('the Prefix can change while the Project has no Tasks', () => {
    story(
      update,
      given(opened),
      message(Message.UpdatedPrefix({ value: 'lv1' })),
      model(model => {
        expect(openForm(model).prefix).toBe('LNCH')
      }),
      checked(false),
      message(Message.UpdatedName({ value: ' Launch v1 ' })),
      message(Message.UpdatedPrefix({ value: 'lv1' })),
      message(Message.SubmittedForm()),
      Command.expectExact(
        UpdateProject({
          token: adaSession.token,
          projectId: launch.id,
          name: 'Launch v1',
          prefix: 'LV1',
          description: 'Everything for the first release',
        }),
      ),
      Command.resolve(
        UpdateProject,
        Message.SucceededUpdateProject({ project: renamedLaunch }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(false)
        expect(model.form).toEqual(Form.Closed())
      }),
      expectOutMessage(OutMessage.SavedProject({ project: renamedLaunch })),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
    )
  })

  test('the Prefix is fixed once the Project has Tasks', () => {
    story(
      update,
      given(opened),
      checked(true),
      message(Message.UpdatedPrefix({ value: 'LV1' })),
      model(model => {
        expect(openForm(model).prefix).toBe('LNCH')
      }),
    )
  })

  test('the Prefix stays fixed when the check for Tasks fails', () => {
    story(
      update,
      given(opened),
      message(
        Message.FailedCheckTasks({
          projectId: launch.id,
          error: ApiError.ServerError(),
        }),
      ),
      message(Message.UpdatedPrefix({ value: 'LV1' })),
      model(model => {
        expect(openForm(model).prefix).toBe('LNCH')
      }),
    )
  })

  test('a Project needs a name and a valid Prefix', () => {
    story(
      update,
      given(opened),
      checked(false),
      message(Message.UpdatedPrefix({ value: 'TUL' })),
      message(Message.SubmittedForm()),
      Command.expectNone(),
      message(Message.UpdatedPrefix({ value: 'LNCH' })),
      message(Message.UpdatedName({ value: '  ' })),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('a failed save keeps the form so it can be sent again', () => {
    story(
      update,
      given(opened),
      message(Message.SubmittedForm()),
      Command.resolve(
        UpdateProject,
        Message.FailedUpdateProject({
          projectId: launch.id,
          error: ApiError.Conflict(),
        }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(openForm(model).mode).toEqual(
          Mode.Editing({
            submission: Submission.Failed({ error: ApiError.Conflict() }),
          }),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('deleting a Project asks first, then closes the dialog', () => {
    story(
      update,
      given(opened),
      checked(false),
      message(Message.ClickedDeleteProject()),
      model(model => {
        expect(openForm(model).mode).toEqual(
          Mode.ConfirmingDelete({ deletion: Submission.Idle() }),
        )
      }),
      Command.expectNone(),
      message(Message.ClickedConfirmDelete()),
      Command.expectExact(
        DeleteProject({ token: adaSession.token, projectId: launch.id }),
      ),
      Command.resolve(
        DeleteProject,
        Message.SucceededDeleteProject({ projectId: launch.id }),
      ),
      model(model => {
        expect(model.dialog.isOpen).toBe(false)
      }),
      expectOutMessage(OutMessage.DeletedProject({ projectId: launch.id })),
      Command.resolve(
        Dialog.CloseDialog,
        Dialog.Message.CompletedCloseDialog(),
      ),
    )
  })

  test('cancelling a delete goes back to the form', () => {
    story(
      update,
      given(opened),
      message(Message.ClickedDeleteProject()),
      message(Message.ClickedCancelDelete()),
      model(model => {
        expect(openForm(model).mode).toEqual(
          Mode.Editing({ submission: Submission.Idle() }),
        )
      }),
    )
  })

  test('a Project known to have Tasks is not sent for deletion', () => {
    story(
      update,
      given(opened),
      checked(true),
      message(Message.ClickedDeleteProject()),
      message(Message.ClickedConfirmDelete()),
      Command.expectNone(),
    )
  })

  test('a 409 on delete means the Project has Tasks, which fixes its Prefix', () => {
    story(
      update,
      given(opened),
      checked(false),
      message(Message.UpdatedPrefix({ value: 'LV1' })),
      message(Message.ClickedDeleteProject()),
      message(Message.ClickedConfirmDelete()),
      Command.resolve(
        DeleteProject,
        Message.FailedDeleteProject({
          projectId: launch.id,
          error: ApiError.Conflict(),
        }),
      ),
      model(model => {
        const form = openForm(model)
        expect(form.tasksCheck).toEqual(TasksCheck.Success({ data: true }))
        expect(form.prefix).toBe('LNCH')
        expect(model.dialog.isOpen).toBe(true)
      }),
      expectNoOutMessage(),
    )
  })

  test('a result for another Project only reports the change', () => {
    const other = { ...launch, id: 'other-project', name: 'Other' }
    story(
      update,
      given(opened),
      message(Message.SucceededUpdateProject({ project: other })),
      model(model => {
        expect(model.dialog.isOpen).toBe(true)
        expect(openForm(model).project).toEqual(launch)
      }),
      expectOutMessage(OutMessage.SavedProject({ project: other })),
    )
  })
})
