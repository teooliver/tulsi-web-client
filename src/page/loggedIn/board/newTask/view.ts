import { Option } from 'effect'
import { Submodel } from 'foldkit'
import { Attribute, Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import { type Column } from '../../../../api/generated'
import { drawerStyles, drawerView } from '../../../../ui/drawer'
import {
  formStyles,
  submitButtonView,
  textFieldView,
  textareaFieldView,
} from '../../../../ui/form'
import {
  type ErrorTextOverrides,
  isSubmitting,
  submissionErrorView,
} from '../../../../ui/submission'
import {
  columnFieldView,
  estimateFieldView,
  projectFieldView,
} from '../../taskForm'
import { Message } from './message'
import {
  COLUMN_SELECT_ID,
  DESCRIPTION_INPUT_ID,
  ESTIMATE_INPUT_ID,
  type Form,
  Model,
  NEW_TASK_BUTTON_ID,
  NEW_TASK_SHORTCUT,
  PROJECT_PICKER_ID,
  TITLE_INPUT_ID,
  canSubmit,
} from './model'
import styles from './view.module.css'

// VIEW

/**
 * The Board's Columns, in Position order, and the one the form starts on, which
 * is none only when there are no Columns.
 */
export type ViewInputs = Readonly<{
  columns: ReadonlyArray<Column>
  maybeDefaultColumn: Option.Option<Column>
}>

const errorTexts: ErrorTextOverrides = {
  NotFound: () => 'This Column no longer exists.',
  BadRequest: () => 'This Project no longer exists. Pick another one.',
}

const NO_COLUMNS_HINT = 'Add a Column in Config before adding Tasks.'

const newTaskButton = (
  attributes: ReadonlyArray<Attribute<Message>>,
  h: HtmlBuilder<Message>,
): Html =>
  h.button(
    [
      ...attributes,
      h.Id(NEW_TASK_BUTTON_ID),
      h.Class(styles.newTaskButton),
      h.AriaKeyshortcuts(NEW_TASK_SHORTCUT),
    ],
    [
      'New Task',
      h.kbd(
        [h.Class(styles.shortcutHint), h.AriaHidden(true)],
        [NEW_TASK_SHORTCUT],
      ),
    ],
  )

/** Opens the drawer on the Default Column, or says why it can't. */
const newTaskButtonView = (
  maybeDefaultColumn: Option.Option<Column>,
  h: HtmlBuilder<Message>,
): Html =>
  Option.match(maybeDefaultColumn, {
    onNone: () =>
      Button.view(
        {
          isDisabled: true,
          toView: attributes =>
            newTaskButton([...attributes.button, h.Title(NO_COLUMNS_HINT)], h),
        },
        h,
      ),
    onSome: column =>
      Button.view(
        {
          onClick: Message.ClickedNewTask({ columnId: column.id }),
          toView: attributes => newTaskButton(attributes.button, h),
        },
        h,
      ),
  })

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

// DRAWER

const formView = (
  form: Form,
  columns: ReadonlyArray<Column>,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.Class(drawerStyles.form), h.OnSubmit(Message.SubmittedForm())],
    [
      submissionErrorView(form.submission, h, errorTexts),
      titleFieldView(form, h),
      descriptionFieldView(form, h),
      projectFieldView(
        {
          field: form.project,
          pickerId: PROJECT_PICKER_ID,
          toParentMessage: message =>
            Message.GotProjectPickerMessage({ message }),
          onRetry: Message.ClickedRetryFetchProjects(),
        },
        h,
      ),
      columnFieldView(
        {
          id: COLUMN_SELECT_ID,
          value: form.columnId,
          onChange: columnId => Message.SelectedColumn({ columnId }),
          columns,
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
      h.div(
        [h.Class(drawerStyles.actions)],
        [
          h.button(
            [...render.closeButton, h.Class(formStyles.secondaryButton)],
            ['Cancel'],
          ),
          submitButtonView(
            isSubmitting(form.submission) ? 'Adding…' : 'Add Task',
            !canSubmit(form),
            h,
          ),
        ],
      ),
    ],
  )

const drawerContentView = (
  model: Model,
  columns: ReadonlyArray<Column>,
  h: HtmlBuilder<Message>,
): Html =>
  drawerView(
    {
      slotId: 'new-task-drawer',
      model: model.drawer,
      title: 'New Task',
      toParentMessage: message => Message.GotDrawerMessage({ message }),
      maybeContent: Option.map(
        model.maybeForm,
        form => (render: Dialog.RenderInfo) =>
          formView(form, columns, render, h),
      ),
    },
    h,
  )

/**
 * The "New Task" button, and the drawer it opens with a form that adds a Task
 * to the bottom of a Column.
 */
export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, { columns, maybeDefaultColumn }, h) =>
    h.div(
      [],
      [
        newTaskButtonView(maybeDefaultColumn, h),
        drawerContentView(model, columns, h),
      ],
    ),
)
