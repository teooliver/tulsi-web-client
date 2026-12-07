import { Option, String, pipe } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../../api/client'
import { type AccessToken } from '../../../domain/session'
import { Submission, isSubmitting } from '../../../ui/submission'
import { CreateProject } from './command'
import { Message, OutMessage } from './message'
import { type Model } from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

// FORM

const clearForm = (model: Model): Model =>
  modifyFields(model, {
    name: () => '',
    description: () => '',
    submission: () => Submission.Idle(),
  })

export const canSubmit = (model: Model): boolean =>
  String.isNonEmpty(String.trim(model.name)) && !isSubmitting(model.submission)

// DIALOG

const readDialog = (model: Model) => Option.some(model.dialog)
const writeDialog = (model: Model, nextDialog: Dialog.Model): Model =>
  modifyFields(model, { dialog: () => nextDialog })
const toGotDialogMessage = (message: Dialog.Message): Message =>
  Message.GotDialogMessage({ message })

const foldDialogOutMessage = Dialog.OutMessage.match<
  Update.Step<Model, Message>
>({
  Opened: () => stepModel => ({ model: stepModel }),
  Closed: () => stepModel => ({ model: stepModel }),
})

const foldDialog = Update.foldChild({
  update: Dialog.update,
  read: readDialog,
  write: writeDialog,
  toParentMessage: toGotDialogMessage,
  foldOutMessage: foldDialogOutMessage,
})

const foldDialogOpen = Update.foldChildStep({
  update: Dialog.open,
  read: readDialog,
  write: writeDialog,
  toParentMessage: toGotDialogMessage,
  foldOutMessage: foldDialogOutMessage,
})

const foldDialogClose = Update.foldChildStep({
  update: Dialog.close,
  read: readDialog,
  write: writeDialog,
  toParentMessage: toGotDialogMessage,
  foldOutMessage: foldDialogOutMessage,
})

// UPDATE

/**
 * The form starts empty each time the dialog opens. A result that arrives
 * after its dialog was closed or opened again leaves the form alone.
 */
export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    ClickedNewProject: () => foldDialogOpen(clearForm(model)),

    GotDialogMessage: ({ message: dialogMessage }) =>
      foldDialog(model, dialogMessage),

    UpdatedName: ({ value }) => ({
      model: modifyFields(model, { name: () => value }),
    }),

    UpdatedDescription: ({ value }) => ({
      model: modifyFields(model, { description: () => value }),
    }),

    SubmittedForm: () => {
      if (!canSubmit(model)) {
        return { model }
      }
      return {
        model: modifyFields(model, {
          submission: () => Submission.Submitting(),
        }),
        commands: [
          CreateProject({
            token,
            name: String.trim(model.name),
            description: String.trim(model.description),
          }),
        ],
      }
    },

    SucceededCreateProject: ({ project }) => {
      const createdProject = OutMessage.CreatedProject({ project })
      if (isSubmitting(model.submission)) {
        return pipe(
          foldDialogClose(clearForm(model)),
          Update.withOutMessage(createdProject),
        )
      }
      return { model, outMessage: createdProject }
    },

    FailedCreateProject: ({ error }) => {
      if (error._tag === 'Unauthorized') {
        return { model, outMessage: OutMessage.ExpiredSession() }
      }
      if (isSubmitting(model.submission)) {
        return {
          model: modifyFields(model, {
            submission: () => Submission.Failed({ error }),
          }),
        }
      }
      return { model }
    },
  })
