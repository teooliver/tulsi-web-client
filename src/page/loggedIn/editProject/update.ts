import { Option, String, pipe } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../../api/client'
import { type Project } from '../../../api/generated'
import { type AccessToken } from '../../../domain/session'
import { overlayFolds } from '../../../ui/overlay'
import { Submission, isSubmitting, recordFailure } from '../../../ui/submission'
import { CheckTasks, DeleteProject, UpdateProject } from './command'
import { Message, OutMessage } from './message'
import {
  Form,
  Mode,
  type Model,
  type OpenForm,
  TasksCheck,
  canChangePrefix,
  canSubmit,
  hasKnownTasks,
  openFor,
} from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

// DIALOG

const foldDialogs = overlayFolds(Dialog, {
  read: (model: Model) => model.dialog,
  write: (model: Model, nextDialog: Dialog.Model): Model =>
    modifyFields(model, { dialog: () => nextDialog }),
  toParentMessage: (message: Dialog.Message): Message =>
    Message.GotDialogMessage({ message }),
})

// FORM

/** The open form, if it is for this Project. */
const maybeFormFor = (
  model: Model,
  projectId: string,
): Option.Option<OpenForm> => {
  const { form } = model
  return form._tag === 'Open' && form.project.id === projectId
    ? Option.some(form)
    : Option.none()
}

const maybeOpenForm = (model: Model): Option.Option<OpenForm> => {
  const { form } = model
  return form._tag === 'Open' ? Option.some(form) : Option.none()
}

const withForm = (model: Model, nextForm: OpenForm): Model =>
  modifyFields(model, { form: () => nextForm })

/** Changes the open form. Without one, nothing changes. */
const whenOpen = (
  model: Model,
  onOpen: (form: OpenForm) => UpdateReturn,
): UpdateReturn =>
  Option.match(maybeOpenForm(model), {
    onNone: () => ({ model }),
    onSome: onOpen,
  })

const editField = (
  model: Model,
  toNextForm: (form: OpenForm) => OpenForm,
): UpdateReturn =>
  whenOpen(model, form => ({ model: withForm(model, toNextForm(form)) }))

const isUpdating = (form: OpenForm): boolean =>
  form.mode._tag === 'Editing' && isSubmitting(form.mode.submission)

const isDeleting = (form: OpenForm): boolean =>
  form.mode._tag === 'ConfirmingDelete' && isSubmitting(form.mode.deletion)

/** The Project turned out to have Tasks, so its Prefix is fixed. */
const withTasks = (form: OpenForm): OpenForm =>
  modifyFields(form, {
    tasksCheck: () => TasksCheck.Success({ data: true }),
    prefix: () => form.project.prefix,
  })

// OPEN

/**
 * Opens the dialog on a Project, starting the form from it and checking
 * whether it has Tasks.
 */
export const open = (
  model: Model,
  project: Project,
  token: AccessToken,
): Update.Return<Model, Message, Api> =>
  Update.combine(withForm(model, openFor(project)), [
    foldDialogs.open,
    stepModel => ({
      model: stepModel,
      commands: [CheckTasks({ token, projectId: project.id })],
    }),
  ])

// UPDATE

/**
 * A result for
 * a Project that is no longer being edited only reports the change. Deleting
 * a Project that still has Tasks fails with a 409, which also fixes its Prefix.
 */
export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    GotDialogMessage: ({ message: dialogMessage }) =>
      foldDialogs.fold(model, dialogMessage),

    UpdatedName: ({ value }) =>
      editField(model, form => modifyFields(form, { name: () => value })),

    UpdatedPrefix: ({ value }) =>
      editField(model, form =>
        canChangePrefix(form)
          ? modifyFields(form, {
              prefix: () => String.toUpperCase(String.trim(value)),
            })
          : form,
      ),

    UpdatedDescription: ({ value }) =>
      editField(model, form =>
        modifyFields(form, { description: () => value }),
      ),

    SucceededCheckTasks: ({ projectId, hasTasks }) =>
      Option.match(maybeFormFor(model, projectId), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: form => ({
          model: withForm(
            model,
            hasTasks
              ? withTasks(form)
              : modifyFields(form, {
                  tasksCheck: () => TasksCheck.Success({ data: false }),
                }),
          ),
        }),
      }),

    FailedCheckTasks: ({ projectId, error }) =>
      Option.match(maybeFormFor(model, projectId), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: form => ({
          model: withForm(
            model,
            modifyFields(form, {
              tasksCheck: () => TasksCheck.Failure({ error }),
            }),
          ),
        }),
      }),

    SubmittedForm: () =>
      whenOpen(model, form =>
        canSubmit(form)
          ? {
              model: withForm(
                model,
                modifyFields(form, {
                  mode: () =>
                    Mode.Editing({ submission: Submission.Submitting() }),
                }),
              ),
              commands: [
                UpdateProject({
                  token,
                  projectId: form.project.id,
                  name: String.trim(form.name),
                  prefix: form.prefix,
                  description: String.trim(form.description),
                }),
              ],
            }
          : { model },
      ),

    SucceededUpdateProject: ({ project }) => {
      const savedProject = OutMessage.SavedProject({ project })
      return Option.match(
        Option.filter(maybeFormFor(model, project.id), isUpdating),
        {
          onNone: (): UpdateReturn => ({ model, outMessage: savedProject }),
          onSome: () =>
            pipe(
              foldDialogs.close(
                modifyFields(model, { form: () => Form.Closed() }),
              ),
              Update.withOutMessage(savedProject),
            ),
        },
      )
    },

    FailedUpdateProject: ({ projectId, error }) =>
      Option.match(maybeFormFor(model, projectId), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: form => ({
          model: withForm(
            model,
            modifyFields(form, {
              mode: mode =>
                mode._tag === 'Editing'
                  ? Mode.Editing({
                      submission: recordFailure(mode.submission, error),
                    })
                  : mode,
            }),
          ),
        }),
      }),

    ClickedDeleteProject: () =>
      editField(model, form =>
        form.mode._tag === 'Editing' && !isUpdating(form)
          ? modifyFields(form, {
              mode: () =>
                Mode.ConfirmingDelete({ deletion: Submission.Idle() }),
            })
          : form,
      ),

    ClickedCancelDelete: () =>
      editField(model, form =>
        form.mode._tag === 'ConfirmingDelete' && !isDeleting(form)
          ? modifyFields(form, {
              mode: () => Mode.Editing({ submission: Submission.Idle() }),
            })
          : form,
      ),

    ClickedConfirmDelete: () =>
      whenOpen(model, form =>
        form.mode._tag === 'ConfirmingDelete' &&
        !isDeleting(form) &&
        !hasKnownTasks(form)
          ? {
              model: withForm(
                model,
                modifyFields(form, {
                  mode: () =>
                    Mode.ConfirmingDelete({
                      deletion: Submission.Submitting(),
                    }),
                }),
              ),
              commands: [DeleteProject({ token, projectId: form.project.id })],
            }
          : { model },
      ),

    SucceededDeleteProject: ({ projectId }) => {
      const deletedProject = OutMessage.DeletedProject({ projectId })
      return Option.match(
        Option.filter(maybeFormFor(model, projectId), isDeleting),
        {
          onNone: (): UpdateReturn => ({ model, outMessage: deletedProject }),
          onSome: () =>
            pipe(
              foldDialogs.close(
                modifyFields(model, { form: () => Form.Closed() }),
              ),
              Update.withOutMessage(deletedProject),
            ),
        },
      )
    },

    FailedDeleteProject: ({ projectId, error }) =>
      Option.match(maybeFormFor(model, projectId), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: form => {
          const failedForm = modifyFields(form, {
            mode: mode =>
              mode._tag === 'ConfirmingDelete'
                ? Mode.ConfirmingDelete({
                    deletion: recordFailure(mode.deletion, error),
                  })
                : mode,
          })
          return {
            model: withForm(
              model,
              error._tag === 'Conflict' ? withTasks(failedForm) : failedForm,
            ),
          }
        },
      }),
  })
