import { Option } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import {
  formStyles,
  submitButtonView,
  textFieldView,
  textareaFieldView,
} from '../../../ui/form'
import formDialogStyles from '../../../ui/formDialog.module.css'
import { prefixErrorTexts, prefixFieldView } from '../../../ui/prefixField'
import {
  type ErrorTextOverrides,
  type Submission,
  isSubmitting,
  submissionErrorView,
} from '../../../ui/submission'
import { Message } from './message'
import {
  DESCRIPTION_FIELD_ID,
  DIALOG_ID,
  Mode,
  type Model,
  NAME_FIELD_ID,
  type OpenForm,
  PREFIX_FIELD_ID,
  canSubmit,
  hasKnownTasks,
} from './model'
import styles from './view.module.css'

// VIEW

const DESCRIPTION_ROWS = 4

const CHECKING_TASKS = 'Checking whether this Project has Tasks…'
const CHECK_TASKS_FAILED =
  "Couldn't check whether this Project has Tasks, so its Prefix can't be changed right now."

/** Why the Prefix can't be changed right now, if it can't. */
const maybePrefixLockedReason = (form: OpenForm): Option.Option<string> =>
  AsyncData.matchData(form.tasksCheck, {
    onEmpty: () => Option.some(CHECKING_TASKS),
    onFailure: () => Option.some(CHECK_TASKS_FAILED),
    onData: hasTasks =>
      hasTasks
        ? Option.some(
            `This Project has Tasks, so its Prefix can't change: their Task References start with ${form.project.prefix}.`,
          )
        : Option.none(),
  })

const updateErrorTexts = (form: OpenForm): ErrorTextOverrides => ({
  ...prefixErrorTexts(form.prefix),
  Conflict: () =>
    `The Prefix can't change to ${form.prefix}: another Project uses it, or this Project now has Tasks.`,
  NotFound: () => 'This Project no longer exists.',
})

const deleteErrorTexts: ErrorTextOverrides = {
  NotFound: () => 'This Project no longer exists.',
}

const editFormView = (
  form: OpenForm,
  submission: Submission,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.Class(formStyles.form), h.OnSubmit(Message.SubmittedForm())],
    [
      submissionErrorView(submission, h, updateErrorTexts(form)),
      textFieldView(
        {
          id: NAME_FIELD_ID,
          label: 'Name',
          type: 'text',
          autocomplete: 'off',
          value: form.name,
          onInput: value => Message.UpdatedName({ value }),
        },
        h,
      ),
      prefixFieldView(
        {
          id: PREFIX_FIELD_ID,
          prefix: form.prefix,
          onInput: value => Message.UpdatedPrefix({ value }),
          maybeLockedReason: maybePrefixLockedReason(form),
        },
        h,
      ),
      textareaFieldView(
        {
          id: DESCRIPTION_FIELD_ID,
          label: 'Description',
          value: form.description,
          rows: DESCRIPTION_ROWS,
          onInput: value => Message.UpdatedDescription({ value }),
        },
        h,
      ),
      h.div(
        [h.Class(styles.actions)],
        [
          Button.view(
            {
              onClick: Message.ClickedDeleteProject(),
              isDisabled: isSubmitting(submission),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(styles.deleteButton)],
                  ['Delete Project'],
                ),
            },
            h,
          ),
          h.span([h.Class(styles.spacer)]),
          h.button(
            [...render.closeButton, h.Class(formStyles.secondaryButton)],
            ['Cancel'],
          ),
          submitButtonView(
            isSubmitting(submission) ? 'Saving…' : 'Save',
            !canSubmit(form),
            h,
          ),
        ],
      ),
    ],
  )

const cancelDeleteButtonView = (
  label: string,
  isDisabled: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  Button.view(
    {
      onClick: Message.ClickedCancelDelete(),
      isDisabled,
      toView: attributes =>
        h.button(
          [...attributes.button, h.Class(formStyles.secondaryButton)],
          [label],
        ),
    },
    h,
  )

const cannotDeleteView = (form: OpenForm, h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(styles.confirmation)],
    [
      h.p(
        [h.Role('alert'), h.Class(formStyles.error)],
        [
          `${form.project.name} still has Tasks, so it can't be deleted. Delete its Tasks first.`,
        ],
      ),
      h.div(
        [h.Class(styles.actions)],
        [
          h.span([h.Class(styles.spacer)]),
          cancelDeleteButtonView('Back', false, h),
        ],
      ),
    ],
  )

const confirmDeleteView = (
  form: OpenForm,
  deletion: Submission,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(styles.confirmation)],
    [
      submissionErrorView(deletion, h, deleteErrorTexts),
      h.p(
        [h.Class(styles.confirmationText)],
        [`Delete ${form.project.name}? This can't be undone.`],
      ),
      h.div(
        [h.Class(styles.actions)],
        [
          h.span([h.Class(styles.spacer)]),
          cancelDeleteButtonView('Cancel', isSubmitting(deletion), h),
          Button.view(
            {
              onClick: Message.ClickedConfirmDelete(),
              isDisabled: isSubmitting(deletion),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(styles.confirmDeleteButton)],
                  [isSubmitting(deletion) ? 'Deleting…' : 'Delete Project'],
                ),
            },
            h,
          ),
        ],
      ),
    ],
  )

const panelView = (
  form: OpenForm,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(formDialogStyles.backdrop)]),
  h.div(
    [...render.panel, h.Class(formDialogStyles.panel)],
    [
      h.h2(
        [...render.title, h.Class(formDialogStyles.title)],
        [`Edit ${form.project.name}`],
      ),
      Mode.match(form.mode, {
        Editing: ({ submission }) => editFormView(form, submission, render, h),
        ConfirmingDelete: ({ deletion }) =>
          hasKnownTasks(form)
            ? cannotDeleteView(form, h)
            : confirmDeleteView(form, deletion, h),
      }),
    ],
  ),
]

/** The dialog for editing or deleting a Project, opened with `open`. */
export const view = Submodel.defineView<Model, Message>((model, h) => {
  const { form } = model
  return h.submodel({
    slotId: DIALOG_ID,
    model: model.dialog,
    view: Dialog.view,
    viewInputs: {
      toView: (render: Dialog.RenderInfo) =>
        h.dialog(
          [...render.dialog],
          render.isVisible && form._tag === 'Open'
            ? panelView(form, render, h)
            : [],
        ),
    },
    toParentMessage: message => Message.GotDialogMessage({ message }),
  })
})
