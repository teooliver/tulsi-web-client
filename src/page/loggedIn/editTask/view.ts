import { Array, Option, String, pipe } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Checkbox, Select } from '@foldkit/ui'

import { type Label, type User } from '../../../api/generated'
import { drawerStyles, drawerView } from '../../../ui/drawer'
import {
  formErrorView,
  formStyles,
  submitButtonView,
  textFieldView,
  textareaFieldView,
} from '../../../ui/form'
import {
  type ErrorTextOverrides,
  submissionErrorText,
} from '../../../ui/submission'
import {
  NO_COLUMN,
  estimateFieldView,
  groupedColumnFieldView,
  projectFieldView,
} from '../taskForm'
import { Message } from './message'
import {
  ASSIGNEE_SELECT_ID,
  CANCEL_BUTTON_ID,
  COLUMN_SELECT_ID,
  type Choices,
  DESCRIPTION_INPUT_ID,
  EDIT_TASK_BUTTON_ID,
  ESTIMATE_INPUT_ID,
  type FailedLabelChange,
  type Form,
  KEEP_EDITING_BUTTON_ID,
  LABEL_CHECKBOX_ID_PREFIX,
  Model,
  PROJECT_PICKER_ID,
  Saving,
  TITLE_INPUT_ID,
  canSave,
  isSaving,
} from './model'
import styles from './view.module.css'

// VIEW

/** The button that opens the Edit drawer, for the Task dialog and page. */
export const editTaskButtonView = <ParentMessage>(
  onClick: ParentMessage,
  h: HtmlBuilder<ParentMessage>,
): Html =>
  Button.view(
    {
      onClick,
      toView: attributes =>
        h.button(
          [
            ...attributes.button,
            h.Id(EDIT_TASK_BUTTON_ID),
            h.Class(styles.editButton),
          ],
          ['Edit'],
        ),
    },
    h,
  )

const errorTexts: ErrorTextOverrides = {
  NotFound: () =>
    'This Task, or the Project, Assignee or Column you picked, no longer exists.',
}

const labelName = (labels: ReadonlyArray<Label>, labelId: string): string =>
  pipe(
    Array.findFirst(labels, label => label.id === labelId),
    Option.match({ onNone: () => 'A Label', onSome: label => label.name }),
  )

const failedLabelChangeText = (
  failed: FailedLabelChange,
  labels: ReadonlyArray<Label>,
): string =>
  failed.labelChange === 'Attach'
    ? `${labelName(labels, failed.labelId)} was not added.`
    : `${labelName(labels, failed.labelId)} was not removed.`

const partlySavedView = (
  form: Form,
  failedLabelChanges: ReadonlyArray<FailedLabelChange>,
  h: HtmlBuilder<Message>,
): Html => {
  const labels = Option.match(AsyncData.getData(form.choices), {
    onNone: (): ReadonlyArray<Label> => [],
    onSome: ({ labels }) => labels,
  })
  return h.div(
    [h.Role('alert'), h.Class(formStyles.error)],
    [
      'Your other changes were saved, but not all the Labels:',
      h.ul(
        [h.Class(styles.failedLabelChanges)],
        Array.map(failedLabelChanges, failed =>
          h.keyed('li')(
            failed.labelId,
            [],
            [failedLabelChangeText(failed, labels)],
          ),
        ),
      ),
      'Save again to try them again.',
    ],
  )
}

const savingErrorView = (form: Form, h: HtmlBuilder<Message>): Html =>
  Saving.match(form.saving, {
    Idle: () => h.empty,
    Saving: () => h.empty,
    Failed: ({ error }) =>
      formErrorView(
        `Your changes were not saved. ${submissionErrorText(error, errorTexts)}`,
        h,
      ),
    PartlySaved: ({ failedLabelChanges }) =>
      partlySavedView(form, failedLabelChanges, h),
  })

// FIELDS

const titleFieldView = (form: Form, h: HtmlBuilder<Message>): Html =>
  textFieldView(
    {
      id: TITLE_INPUT_ID,
      label: 'Title',
      type: 'text',
      autocomplete: 'off',
      value: form.title,
      onInput: value => Message.UpdatedTitle({ value }),
    },
    h,
  )

const descriptionFieldView = (form: Form, h: HtmlBuilder<Message>): Html =>
  textareaFieldView(
    {
      id: DESCRIPTION_INPUT_ID,
      label: 'Description (optional)',
      value: form.description,
      rows: 4,
      onInput: value => Message.UpdatedDescription({ value }),
    },
    h,
  )

const NO_ONE = ''

const assigneeFieldView = (
  form: Form,
  users: ReadonlyArray<User>,
  h: HtmlBuilder<Message>,
): Html => {
  const value = Option.getOrElse(form.maybeAssigneeId, () => NO_ONE)
  return Select.view(
    {
      id: ASSIGNEE_SELECT_ID,
      value,
      onChange: userId =>
        Message.SelectedAssignee({
          maybeUserId: String.isEmpty(userId)
            ? Option.none()
            : Option.some(userId),
        }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Assignee'],
            ),
            h.select(
              [...attributes.select, h.Class(formStyles.input)],
              [
                h.keyed('option')(
                  NO_ONE,
                  [h.Value(NO_ONE), h.Selected(value === NO_ONE)],
                  ['No one'],
                ),
                ...Array.map(users, user =>
                  h.keyed('option')(
                    user.id,
                    [h.Value(user.id), h.Selected(user.id === value)],
                    [user.name],
                  ),
                ),
              ],
            ),
          ],
        ),
    },
    h,
  )
}

const columnFieldView = (
  form: Form,
  choices: Choices,
  h: HtmlBuilder<Message>,
): Html =>
  groupedColumnFieldView(
    {
      id: COLUMN_SELECT_ID,
      value: Option.getOrElse(form.maybeColumnId, () => NO_COLUMN),
      onChange: columnId => Message.SelectedColumn({ columnId }),
      boardsWithColumns: choices.boardsWithColumns,
    },
    h,
  )

const labelOptionView = (
  form: Form,
  label: Label,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('div')(
    label.id,
    [],
    [
      Checkbox.view(
        {
          id: `${LABEL_CHECKBOX_ID_PREFIX}${label.id}`,
          isChecked: Array.contains(form.labelIds, label.id),
          onToggle: isChecked =>
            Message.ToggledLabel({ labelId: label.id, isChecked }),
          toView: attributes =>
            h.div(
              [h.Class(styles.labelOption)],
              [
                h.button(
                  [...attributes.checkbox, h.Class(styles.checkbox)],
                  [
                    h.span(
                      [h.AriaHidden(true)],
                      [Array.contains(form.labelIds, label.id) ? '✓' : ''],
                    ),
                  ],
                ),
                h.span(
                  [...attributes.label, h.Class(styles.labelName)],
                  [
                    Option.match(Option.fromNullishOr(label.color), {
                      onNone: () => h.empty,
                      onSome: color =>
                        h.span([
                          h.Class(styles.labelSwatch),
                          h.Style({ backgroundColor: color }),
                          h.AriaHidden(true),
                        ]),
                    }),
                    label.name,
                  ],
                ),
              ],
            ),
        },
        h,
      ),
    ],
  )

const labelsFieldView = (
  form: Form,
  labels: ReadonlyArray<Label>,
  h: HtmlBuilder<Message>,
): Html =>
  h.fieldset(
    [h.Class(styles.labels)],
    [
      h.legend([h.Class(styles.legend)], ['Labels']),
      ...Array.match(labels, {
        onEmpty: () => [h.p([h.Class(styles.note)], ['There are no Labels.'])],
        onNonEmpty: nonEmptyLabels =>
          Array.map(nonEmptyLabels, label => labelOptionView(form, label, h)),
      }),
    ],
  )

/** The Assignee, Column and Labels, once the choices for them are loaded. */
const choiceFieldsView = (
  form: Form,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> =>
  AsyncData.matchData(form.choices, {
    onEmpty: () => [
      h.p(
        [h.Class(styles.note)],
        ['Loading the Assignees, Columns and Labels…'],
      ),
    ],
    onFailure: () => [
      h.div(
        [h.Role('alert'), h.Class(styles.choicesFailed)],
        [
          h.span(
            [],
            ['The Assignees, Columns and Labels could not be loaded.'],
          ),
          Button.view(
            {
              onClick: Message.ClickedRetryFetchChoices(),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(styles.retry)],
                  ['Try again'],
                ),
            },
            h,
          ),
        ],
      ),
    ],
    onData: choices => [
      assigneeFieldView(form, choices.users, h),
      columnFieldView(form, choices, h),
      labelsFieldView(form, choices.labels, h),
    ],
  })

// ACTIONS

const editingActionsView = (form: Form, h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(drawerStyles.actions)],
    [
      Button.view(
        {
          onClick: Message.ClickedCancel(),
          toView: attributes =>
            h.button(
              [
                ...attributes.button,
                h.Id(CANCEL_BUTTON_ID),
                h.Class(formStyles.secondaryButton),
              ],
              ['Cancel'],
            ),
        },
        h,
      ),
      submitButtonView(isSaving(form) ? 'Saving…' : 'Save', !canSave(form), h),
    ],
  )

const CONFIRM_DISCARD_TEXT_ID = 'edit-task-confirm-discard'

const confirmDiscardView = (h: HtmlBuilder<Message>): Html =>
  h.div(
    [
      h.Role('group'),
      h.AriaLabelledBy(CONFIRM_DISCARD_TEXT_ID),
      h.Class(styles.confirmDiscard),
    ],
    [
      h.p(
        [h.Id(CONFIRM_DISCARD_TEXT_ID), h.Class(styles.confirmText)],
        ['Discard your changes?'],
      ),
      Button.view(
        {
          onClick: Message.ClickedKeepEditing(),
          toView: attributes =>
            h.button(
              [
                ...attributes.button,
                h.Id(KEEP_EDITING_BUTTON_ID),
                h.Class(formStyles.secondaryButton),
              ],
              ['Keep editing'],
            ),
        },
        h,
      ),
      Button.view(
        {
          onClick: Message.ClickedDiscardChanges(),
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(styles.discardButton)],
              ['Discard'],
            ),
        },
        h,
      ),
    ],
  )

// DRAWER

const formView = (form: Form, h: HtmlBuilder<Message>): Html =>
  h.form(
    [h.Class(drawerStyles.form), h.OnSubmit(Message.SubmittedForm())],
    [
      savingErrorView(form, h),
      titleFieldView(form, h),
      descriptionFieldView(form, h),
      projectFieldView(
        {
          field: form.project,
          pickerId: PROJECT_PICKER_ID,
          toParentMessage: message =>
            Message.GotProjectPickerMessage({ message }),
          onRetry: Message.ClickedRetryFetchProjects(),
          description: `Changing the Project keeps the Task Reference ${form.reference}.`,
        },
        h,
      ),
      estimateFieldView(
        {
          id: ESTIMATE_INPUT_ID,
          value: form.estimate,
          onInput: value => Message.UpdatedEstimate({ value }),
        },
        h,
      ),
      ...choiceFieldsView(form, h),
      form.mode._tag === 'ConfirmingDiscard'
        ? confirmDiscardView(h)
        : editingActionsView(form, h),
    ],
  )

/** The drawer with the Edit form for one Task. */
export const view = Submodel.defineView<Model, Message>((model, h) =>
  drawerView(
    {
      slotId: 'edit-task-drawer',
      model: model.drawer,
      title: Option.match(model.maybeForm, {
        onNone: () => 'Edit Task',
        onSome: form => `Edit ${form.reference}`,
      }),
      toParentMessage: message => Message.GotDrawerMessage({ message }),
      maybeContent: Option.map(
        model.maybeForm,
        form => () => formView(form, h),
      ),
    },
    h,
  ),
)
