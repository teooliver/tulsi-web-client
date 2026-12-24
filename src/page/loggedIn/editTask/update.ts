import { Array, Option } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../../api/client'
import { type Task } from '../../../api/generated'
import { overlayFolds } from '../../../ui/overlay'
import {
  NO_COLUMN,
  ProjectChoices,
  type ProjectField,
  updateProjectField,
  withProjectChoices,
} from '../taskForm'
import {
  FetchChoices,
  FetchProjects,
  FocusCancelButton,
  FocusEditButton,
  FocusKeepEditing,
  SaveTask,
} from './command'
import { Message, OutMessage } from './message'
import {
  ChoicesData,
  type FailedLabelChange,
  type Form,
  Mode,
  Model,
  Saving,
  type TaskValues,
  canSave,
  changesOf,
  currentValues,
  formFor,
  hasUnsavedChanges,
  isOpen,
  isSaving,
} from './model'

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

/** The open form, while it is waiting for this Task's save. */
const awaitingSave = (model: Model, taskId: string): Option.Option<Form> =>
  Option.filter(
    openForm(model),
    form => form.taskId === taskId && isSaving(form),
  )

// DRAWER

const drawerFolds = overlayFolds(Dialog, {
  read: (model: Model) => model.drawer,
  write: (model: Model, nextDrawer: Dialog.Model): Model =>
    modifyFields(model, { drawer: () => nextDrawer }),
  toParentMessage: (message: Dialog.Message): Message =>
    Message.GotDrawerMessage({ message }),
})

const openDrawer = (
  model: Model,
  task: Task,
  labelIds: ReadonlyArray<string>,
): UpdateReturn =>
  isOpen(model)
    ? { model }
    : Update.combine<Model, Message, Api>(model, [
        stepModel => ({
          model: withForm(stepModel, formFor(task, labelIds)),
          commands: [FetchProjects(), FetchChoices()],
        }),
        drawerFolds.open,
      ])

/**
 * Starts opening the drawer on a Task with the given Labels, first putting
 * focus on the "Edit" button so that focus goes back there when the drawer
 * closes.
 */
export const open = (
  model: Model,
  task: Task,
  labelIds: ReadonlyArray<string>,
): Update.Return<Model, Message> =>
  isOpen(model)
    ? { model }
    : { model, commands: [FocusEditButton({ task, labelIds })] }

const withMode = (form: Form, mode: Mode): Form =>
  modifyFields(form, { mode: () => mode })

/**
 * Closes the drawer, unless that would throw away unsaved changes: then it
 * asks first. Asked again while asking, it goes back to editing. Changes
 * being saved are not thrown away, so the drawer closes.
 */
const requestClose = (model: Model): UpdateReturn =>
  whenOpen(model, form =>
    Mode.match(form.mode, {
      ConfirmingDiscard: (): UpdateReturn => keepEditing(model, form),
      Editing: (): UpdateReturn =>
        isSaving(form) || !hasUnsavedChanges(form)
          ? drawerFolds.close(model)
          : {
              model: withForm(model, withMode(form, Mode.ConfirmingDiscard())),
              commands: [FocusKeepEditing()],
            },
    }),
  )

const keepEditing = (model: Model, form: Form): UpdateReturn => ({
  model: withForm(model, withMode(form, Mode.Editing())),
  commands: [FocusCancelButton()],
})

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

const withProjectChoicesOf = (form: Form, choices: ProjectChoices): Form =>
  withProjectField(form, withProjectChoices(form.project, choices))

// SAVE

/**
 * What the API has after a partly failed save: everything that was sent,
 * except the Label changes that failed.
 */
export const partlySavedValues = (
  sent: TaskValues,
  failedLabelChanges: ReadonlyArray<FailedLabelChange>,
): TaskValues => {
  const failedIds = (labelChange: FailedLabelChange['labelChange']) =>
    Array.map(
      Array.filter(
        failedLabelChanges,
        failed => failed.labelChange === labelChange,
      ),
      ({ labelId }) => labelId,
    )
  return modifyFields(sent, {
    labelIds: labelIds =>
      Array.union(
        Array.difference(labelIds, failedIds('Attach')),
        failedIds('Detach'),
      ),
  })
}

const sentValues = (form: Form): Option.Option<TaskValues> =>
  Saving.match(form.saving, {
    Saving: ({ values }) => Option.some(values),
    Idle: () => Option.none(),
    Failed: () => Option.none(),
    PartlySaved: () => Option.none(),
  })

// UPDATE

/**
 * The drawer closes once its save succeeds. A failed or partly failed save
 * keeps it open with the User's changes. A save that ends after the drawer
 * was closed leaves the form alone, but a saved Task is still reported.
 */
export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    CompletedFocusEditButton: ({ task, labelIds }) =>
      openDrawer(model, task, labelIds),

    GotDrawerMessage: ({ message: drawerMessage }) =>
      drawerMessage._tag === 'RequestedClose'
        ? requestClose(model)
        : drawerFolds.fold(model, drawerMessage),

    ClickedCancel: () => requestClose(model),

    ClickedKeepEditing: () =>
      whenOpen(model, form =>
        form.mode._tag === 'ConfirmingDiscard'
          ? keepEditing(model, form)
          : { model },
      ),

    ClickedDiscardChanges: () =>
      whenOpen(model, form =>
        form.mode._tag === 'ConfirmingDiscard'
          ? drawerFolds.close(model)
          : { model },
      ),

    CompletedFocusKeepEditing: () => ({ model }),

    CompletedFocusCancelButton: () => ({ model }),

    UpdatedTitle: ({ value }) =>
      modifyOpenForm(model, form => modifyFields(form, { title: () => value })),

    UpdatedDescription: ({ value }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, { description: () => value }),
      ),

    GotProjectPickerMessage: ({ message: pickerMessage }) =>
      foldProjectField(model, pickerMessage),

    SelectedAssignee: ({ maybeUserId }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, { maybeAssigneeId: () => maybeUserId }),
      ),

    SelectedColumn: ({ columnId }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, {
          maybeColumnId: maybeColumnId =>
            columnId === NO_COLUMN ? maybeColumnId : Option.some(columnId),
        }),
      ),

    UpdatedEstimate: ({ value }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, { estimate: () => value }),
      ),

    ToggledLabel: ({ labelId, isChecked }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, {
          labelIds: labelIds =>
            isChecked
              ? Array.union(labelIds, [labelId])
              : Array.filter(labelIds, id => id !== labelId),
        }),
      ),

    ClickedRetryFetchProjects: () =>
      whenOpen(model, form => ({
        model: withForm(
          model,
          withProjectChoicesOf(form, ProjectChoices.Loading()),
        ),
        commands: [FetchProjects()],
      })),

    SucceededFetchProjects: ({ projects }) =>
      modifyOpenForm(model, form =>
        withProjectChoicesOf(form, ProjectChoices.Success({ data: projects })),
      ),

    FailedFetchProjects: ({ error }) =>
      modifyOpenForm(model, form =>
        withProjectChoicesOf(form, ProjectChoices.Failure({ error })),
      ),

    ClickedRetryFetchChoices: () =>
      whenOpen(model, form => ({
        model: withForm(
          model,
          modifyFields(form, { choices: () => ChoicesData.Loading() }),
        ),
        commands: [FetchChoices()],
      })),

    SucceededFetchChoices: ({ choices }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, {
          choices: () => ChoicesData.Success({ data: choices }),
        }),
      ),

    FailedFetchChoices: ({ error }) =>
      modifyOpenForm(model, form =>
        modifyFields(form, {
          choices: () => ChoicesData.Failure({ error }),
        }),
      ),

    SubmittedForm: () =>
      whenOpen(model, form => {
        if (!canSave(form)) {
          return { model }
        }
        const changes = changesOf(form)
        return {
          model: withForm(
            model,
            modifyFields(form, {
              saving: () => Saving.Saving({ values: currentValues(form) }),
            }),
          ),
          commands: [
            SaveTask({
              taskId: form.taskId,
              taskChanges: changes.taskChanges,
              attachLabelIds: changes.attachLabelIds,
              detachLabelIds: changes.detachLabelIds,
            }),
          ],
        }
      }),

    SucceededSaveTask: ({ taskId, maybeTask }) => {
      const savedTask = OutMessage.SavedTask({ taskId, maybeTask })
      return Option.isSome(awaitingSave(model, taskId))
        ? Update.withOutMessage(drawerFolds.close(model), savedTask)
        : { model, outMessage: savedTask }
    },

    PartlyFailedSaveTask: ({ taskId, maybeTask, failedLabelChanges }) => {
      const savedTask = OutMessage.SavedTask({ taskId, maybeTask })
      return Option.match(
        Option.flatMap(awaitingSave(model, taskId), form =>
          Option.map(sentValues(form), sent => ({ form, sent })),
        ),
        {
          onNone: (): UpdateReturn => ({ model, outMessage: savedTask }),
          onSome: ({ form, sent }): UpdateReturn => ({
            model: withForm(
              model,
              modifyFields(form, {
                saved: () => partlySavedValues(sent, failedLabelChanges),
                saving: () => Saving.PartlySaved({ failedLabelChanges }),
              }),
            ),
            outMessage: savedTask,
          }),
        },
      )
    },

    FailedSaveTask: ({ taskId, error }) =>
      Option.match(awaitingSave(model, taskId), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: form => ({
          model: withForm(
            model,
            modifyFields(form, { saving: () => Saving.Failed({ error }) }),
          ),
        }),
      }),
  })
