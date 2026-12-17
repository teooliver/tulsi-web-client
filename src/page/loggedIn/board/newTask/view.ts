import { Array, Option, String, pipe } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Attribute, Html, HtmlBuilder, childAttributes } from 'foldkit/html'

import { Button, Combobox, Dialog, Select } from '@foldkit/ui'

import { type Column, type Project } from '../../../../api/generated'
import { projectsRouter } from '../../../../route'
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
import { Message } from './message'
import {
  COLUMN_SELECT_ID,
  DESCRIPTION_INPUT_ID,
  type Form,
  Model,
  NEW_TASK_BUTTON_ID,
  NEW_TASK_SHORTCUT,
  PROJECT_PICKER_ID,
  ProjectPicker,
  TITLE_INPUT_ID,
  canSubmit,
} from './model'
import styles from './view.module.css'

// VIEW

/** The Board's Columns, in Position order. */
export type ViewInputs = Readonly<{ columns: ReadonlyArray<Column> }>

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

/** Opens the drawer on the first Column, or says why it can't. */
const newTaskButtonView = (
  maybeFirstColumn: Option.Option<Column>,
  h: HtmlBuilder<Message>,
): Html =>
  Option.match(maybeFirstColumn, {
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

// COLUMN

const columnFieldView = (
  form: Form,
  columns: ReadonlyArray<Column>,
  h: HtmlBuilder<Message>,
): Html =>
  Select.view(
    {
      id: COLUMN_SELECT_ID,
      value: form.columnId,
      onChange: columnId => Message.SelectedColumn({ columnId }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Column'],
            ),
            h.select(
              [...attributes.select, h.Class(formStyles.input)],
              Array.map(columns, column =>
                h.keyed('option')(
                  column.id,
                  [h.Value(column.id), h.Selected(column.id === form.columnId)],
                  [column.name],
                ),
              ),
            ),
          ],
        ),
    },
    h,
  )

// PROJECT

const PROJECT_LABEL = 'Project'

const PROJECT_PICKER_ANCHOR = {
  placement: 'bottom-start' as const,
  gap: 4,
  padding: 8,
}

const projectName = (
  projects: ReadonlyArray<Project>,
  projectId: string,
): string =>
  pipe(
    Array.findFirst(projects, project => project.id === projectId),
    Option.match({ onNone: () => '', onSome: project => project.name }),
  )

const selectedProjectName = (
  form: Form,
  projects: ReadonlyArray<Project>,
): string =>
  Option.match(form.maybeProjectId, {
    onNone: () => '',
    onSome: projectId => projectName(projects, projectId),
  })

/**
 * The Projects whose name contains what was typed, ignoring case. While the
 * input still shows the chosen Project, every Project is offered.
 */
const matchingProjects = (
  form: Form,
  projects: ReadonlyArray<Project>,
): ReadonlyArray<Project> => {
  const query = String.toLowerCase(String.trim(form.projectPicker.inputValue))
  if (
    String.isEmpty(query) ||
    form.projectPicker.inputValue === selectedProjectName(form, projects)
  ) {
    return projects
  }
  return Array.filter(projects, project =>
    String.includes(query)(String.toLowerCase(project.name)),
  )
}

const projectLabelView = (h: HtmlBuilder<Message>): Html =>
  h.label(
    [h.For(Combobox.inputId(PROJECT_PICKER_ID)), h.Class(formStyles.label)],
    [PROJECT_LABEL],
  )

const projectNoteView = (text: string, h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(formStyles.field)],
    [
      h.span([h.Class(formStyles.label)], [PROJECT_LABEL]),
      h.p([h.Class(styles.projectNote)], [text]),
    ],
  )

const noProjectsView = (h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(formStyles.field)],
    [
      h.span([h.Class(formStyles.label)], [PROJECT_LABEL]),
      h.p(
        [h.Class(styles.projectNote)],
        [
          'Every Task needs a Project, and there are none yet. ',
          h.a(
            [h.Href(projectsRouter()), h.Class(formStyles.link)],
            ['Create a Project'],
          ),
          ' first.',
        ],
      ),
    ],
  )

const projectPickerView = (
  form: Form,
  projects: ReadonlyArray<Project>,
  h: HtmlBuilder<Message>,
): Html => {
  const matching = matchingProjects(form, projects)
  return h.div(
    [h.Class(formStyles.field)],
    [
      projectLabelView(h),
      h.submodel({
        slotId: PROJECT_PICKER_ID,
        model: form.projectPicker,
        view: ProjectPicker.view,
        viewInputs: {
          items: Array.map(matching, project => project.id),
          maybeSelectedValue: form.maybeProjectId,
          restingInputValue: selectedProjectName(form, projects),
          itemToValue: projectId => projectId,
          itemToDisplayText: projectId => projectName(projects, projectId),
          itemToConfig: (projectId, context) => ({
            className: styles.projectOption,
            content: h.span(
              [],
              [
                context.isSelected ? '✓ ' : '',
                projectName(projects, projectId),
              ],
            ),
          }),
          inputPlaceholder: 'Search Projects',
          openOnFocus: true,
          inputAttributes: childAttributes([h.Class(formStyles.input)]),
          inputWrapperAttributes: childAttributes([
            h.Class(styles.projectInputWrapper),
          ]),
          buttonContent: h.span([h.AriaHidden(true)], ['▾']),
          buttonAttributes: childAttributes([
            h.Class(styles.projectToggle),
            h.AriaLabel('Show Projects'),
          ]),
          itemsAttributes: childAttributes([h.Class(styles.projectOptions)]),
          backdropAttributes: childAttributes([
            h.Class(styles.projectBackdrop),
          ]),
          attributes: childAttributes([h.Class(styles.projectPicker)]),
          anchor: PROJECT_PICKER_ANCHOR,
        },
        toParentMessage: message =>
          Message.GotProjectPickerMessage({ message }),
      }),
      Array.isReadonlyArrayEmpty(matching)
        ? h.p(
            [h.Role('status'), h.Class(styles.projectNote)],
            ['No Projects match.'],
          )
        : h.empty,
    ],
  )
}

const projectFieldView = (form: Form, h: HtmlBuilder<Message>): Html =>
  AsyncData.matchData(form.projectChoices, {
    onEmpty: () => projectNoteView('Loading Projects…', h),
    onFailure: () =>
      h.div(
        [h.Class(formStyles.field)],
        [
          h.span([h.Class(formStyles.label)], [PROJECT_LABEL]),
          h.div(
            [h.Role('alert'), h.Class(styles.projectFailed)],
            [
              h.span([], ['The Projects could not be loaded.']),
              Button.view(
                {
                  onClick: Message.ClickedRetryFetchProjects(),
                  toView: attributes =>
                    h.button(
                      [...attributes.button, h.Class(styles.projectRetry)],
                      ['Try again'],
                    ),
                },
                h,
              ),
            ],
          ),
        ],
      ),
    onData: projects =>
      Array.match(projects, {
        onEmpty: () => noProjectsView(h),
        onNonEmpty: projects => projectPickerView(form, projects, h),
      }),
  })

// DRAWER

const formView = (
  form: Form,
  columns: ReadonlyArray<Column>,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.Class(styles.form), h.OnSubmit(Message.SubmittedForm())],
    [
      submissionErrorView(form.submission, h, errorTexts),
      titleFieldView(form, h),
      descriptionFieldView(form, h),
      projectFieldView(form, h),
      columnFieldView(form, columns, h),
      h.div(
        [h.Class(styles.actions)],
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

const drawerPanelView = (
  form: Form,
  columns: ReadonlyArray<Column>,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(styles.backdrop)]),
  h.div(
    [...render.panel, h.Class(styles.panel)],
    [
      h.header(
        [h.Class(styles.panelHeader)],
        [
          h.h2([...render.title, h.Class(styles.panelTitle)], ['New Task']),
          h.button(
            [
              ...render.closeButton,
              h.Class(styles.closeButton),
              h.AriaLabel('Close'),
            ],
            ['×'],
          ),
        ],
      ),
      formView(form, columns, render, h),
    ],
  ),
]

const drawerView = (
  model: Model,
  columns: ReadonlyArray<Column>,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: 'new-task-drawer',
    model: model.drawer,
    view: Dialog.view,
    viewInputs: {
      toView: (render: Dialog.RenderInfo) =>
        h.dialog(
          [...render.dialog],
          Option.match(model.maybeForm, {
            onNone: () => [],
            onSome: form =>
              render.isVisible ? drawerPanelView(form, columns, render, h) : [],
          }),
        ),
    },
    toParentMessage: message => Message.GotDrawerMessage({ message }),
  })

/**
 * The "New Task" button, and the drawer it opens with a form that adds a Task
 * to the bottom of a Column.
 */
export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, { columns }, h) =>
    h.div(
      [],
      [
        newTaskButtonView(Array.head(columns), h),
        drawerView(model, columns, h),
      ],
    ),
)
