import { Option, String } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../../../api/client'
import { parseEstimate } from '../../../../domain/estimate'
import { overlayFolds } from '../../../../ui/overlay'
import {
  Submission,
  isSubmitting,
  recordFailure,
} from '../../../../ui/submission'
import {
  ProjectChoices,
  type ProjectField,
  updateProjectField,
  withProjectChoices,
} from '../../taskForm'
import { CreateTask, FetchProjects, FocusNewTaskButton } from './command'
import { Message, OutMessage } from './message'
import { type Form, Model, canSubmit, emptyForm, isOpen } from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

/** The form the User is filling in, which is none while the drawer is closed. */
const openForm = (model: Model): Option.Option<Form> =>
  isOpen(model) ? model.maybeForm : Option.none()

const withForm = (model: Model, nextForm: Form): Model =>
  modifyFields(model, { maybeForm: () => Option.some(nextForm) })

const whenOpen = (
  model: Model,
  onOpen: (form: Form) => UpdateReturn,
): UpdateReturn =>
  Option.match(openForm(model), {
    onNone: (): UpdateReturn => ({ model }),
    onSome: onOpen,
  })

const modifyOpenForm = (
  model: Model,
  toNextForm: (form: Form) => Form,
): UpdateReturn =>
  whenOpen(model, form => ({ model: withForm(model, toNextForm(form)) }))

// DRAWER

const drawerFolds = overlayFolds(Dialog, {
  read: (model: Model) => model.drawer,
  write: (model: Model, nextDrawer: Dialog.Model): Model =>
    modifyFields(model, { drawer: () => nextDrawer }),
  toParentMessage: (message: Dialog.Message): Message =>
    Message.GotDrawerMessage({ message }),
})

/**
 * Opens the drawer with an empty form that puts the Task into the given
 * Column, and fetches the Projects to pick from.
 */
const openDrawer = (model: Model, columnId: string): UpdateReturn =>
  isOpen(model)
    ? { model }
    : Update.combine<Model, Message, Api>(model, [
        stepModel => ({
          model: withForm(stepModel, emptyForm(columnId)),
          commands: [FetchProjects()],
        }),
        drawerFolds.open,
      ])

/**
 * Starts opening the drawer, first putting focus on the "New Task" button so
 * that focus goes back there when the drawer closes. The Task goes into the
 * given Column unless the User picks another.
 */
export const open = (
  model: Model,
  columnId: string,
): Update.Return<Model, Message> =>
  isOpen(model)
    ? { model }
    : { model, commands: [FocusNewTaskButton({ columnId })] }

// PROJECT PICKER

const withProjectField = (form: Form, nextProject: ProjectField): Form =>
  modifyFields(form, { project: () => nextProject })

const foldProjectField = Update.foldChild({
  update: updateProjectField,
  read: (model: Model) => Option.map(model.maybeForm, ({ project }) => project),
  write: (model: Model, nextProject: ProjectField): Model =>
    Option.match(model.maybeForm, {
      onNone: () => model,
      onSome: form => withForm(model, withProjectField(form, nextProject)),
    }),
  toParentMessage: message => Message.GotProjectPickerMessage({ message }),
})

const withChoices = (form: Form, choices: ProjectChoices): Form =>
  withProjectField(form, withProjectChoices(form.project, choices))

// UPDATE

/**
 * The drawer closes once its Task is added. A result that arrives after the
 * drawer was closed leaves the form alone, but a created Task is still
 * reported so the Board shows it.
 */
export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedNewTask: ({ columnId }) => open(model, columnId),

    CompletedFocusNewTaskButton: ({ columnId }) => openDrawer(model, columnId),

    GotDrawerMessage: ({ message: drawerMessage }) =>
      drawerFolds.fold(model, drawerMessage),

    UpdatedTitle: ({ value }) =>
      modifyOpenForm(model, form => modifyFields(form, { title: () => value })),

    UpdatedDescription: ({ value }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, { description: () => value }),
      ),

    SelectedColumn: ({ columnId }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, { columnId: () => columnId }),
      ),

    UpdatedEstimate: ({ value }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, { estimate: () => value }),
      ),

    GotProjectPickerMessage: ({ message: pickerMessage }) =>
      foldProjectField(model, pickerMessage),

    ClickedRetryFetchProjects: () =>
      whenOpen(model, form => ({
        model: withForm(model, withChoices(form, ProjectChoices.Loading())),
        commands: [FetchProjects()],
      })),

    SucceededFetchProjects: ({ projects }) =>
      modifyOpenForm(model, form =>
        withChoices(form, ProjectChoices.Success({ data: projects })),
      ),

    FailedFetchProjects: ({ error }) =>
      modifyOpenForm(model, form =>
        withChoices(form, ProjectChoices.Failure({ error })),
      ),

    SubmittedForm: () =>
      whenOpen(model, form => {
        if (!canSubmit(form) || Option.isNone(form.project.maybeProjectId)) {
          return { model }
        }
        const description = String.trim(form.description)
        return {
          model: withForm(
            model,
            modifyFields(form, { submission: () => Submission.Submitting() }),
          ),
          commands: [
            CreateTask({
              columnId: form.columnId,
              title: String.trim(form.title),
              description: String.isNonEmpty(description) ? description : null,
              projectId: form.project.maybeProjectId.value,
              estimate: Option.getOrNull(parseEstimate(form.estimate)),
            }),
          ],
        }
      }),

    SucceededCreateTask: ({ columnId, task }) => {
      const createdTask = OutMessage.CreatedTask({ columnId, task })
      const isAwaited = Option.exists(openForm(model), form =>
        isSubmitting(form.submission),
      )
      return isAwaited
        ? Update.withOutMessage(drawerFolds.close(model), createdTask)
        : { model, outMessage: createdTask }
    },

    FailedCreateTask: ({ error }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, {
          submission: submission => recordFailure(submission, error),
        }),
      ),
  })
