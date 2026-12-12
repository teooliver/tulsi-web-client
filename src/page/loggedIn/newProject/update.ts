import { String, pipe } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../../api/client'
import { type AccessToken } from '../../../domain/session'
import { overlayFolds } from '../../../ui/overlay'
import { Submission, isSubmitting, recordFailure } from '../../../ui/submission'
import { CreateProject } from './command'
import { Message, OutMessage } from './message'
import { type Model, PrefixField, canSubmit, prefixOf } from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

// FORM

const clearForm = (model: Model): Model =>
  modifyFields(model, {
    name: () => '',
    prefixField: () => PrefixField.Suggested(),
    description: () => '',
    submission: () => Submission.Idle(),
  })

// DIALOG

const foldDialogs = overlayFolds(Dialog, {
  read: (model: Model) => model.dialog,
  write: (model: Model, nextDialog: Dialog.Model): Model =>
    modifyFields(model, { dialog: () => nextDialog }),
  toParentMessage: (message: Dialog.Message): Message =>
    Message.GotDialogMessage({ message }),
})

// UPDATE

/**
 * The form starts empty each time the dialog opens. A result that arrives
 * after its dialog was closed or opened again leaves the form alone.
 */
export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    ClickedNewProject: () => foldDialogs.open(clearForm(model)),

    GotDialogMessage: ({ message: dialogMessage }) =>
      foldDialogs.fold(model, dialogMessage),

    UpdatedName: ({ value }) => ({
      model: modifyFields(model, { name: () => value }),
    }),

    UpdatedPrefix: ({ value }) => ({
      model: modifyFields(model, {
        prefixField: () =>
          PrefixField.Typed({ value: String.toUpperCase(String.trim(value)) }),
      }),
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
            prefix: prefixOf(model),
            description: String.trim(model.description),
          }),
        ],
      }
    },

    SucceededCreateProject: ({ project }) => {
      const createdProject = OutMessage.CreatedProject({ project })
      if (isSubmitting(model.submission)) {
        return pipe(
          foldDialogs.close(clearForm(model)),
          Update.withOutMessage(createdProject),
        )
      }
      return { model, outMessage: createdProject }
    },

    FailedCreateProject: ({ error }) => {
      return {
        model: modifyFields(model, {
          submission: submission => recordFailure(submission, error),
        }),
      }
    },
  })
