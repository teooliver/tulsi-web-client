import { Array, Option, String, pipe } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder, childAttributes } from 'foldkit/html'

import { Button, Combobox } from '@foldkit/ui'

import { type Project } from '../../../../api/generated'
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
  DESCRIPTION_INPUT_ID,
  Model,
  PROJECT_PICKER_ID,
  ProjectPicker,
  TITLE_INPUT_ID,
  addTaskButtonId,
  canSubmit,
} from './model'
import styles from './view.module.css'

// VIEW

type OpenModel = typeof Model.Open.Type

/** The Column whose New Task button or form this is. */
export type ViewInputs = Readonly<{ columnId: string; columnName: string }>

const errorTexts: ErrorTextOverrides = {
  NotFound: () => 'This Column no longer exists.',
  BadRequest: () => 'This Project no longer exists. Pick another one.',
}

const addTaskButtonView = (inputs: ViewInputs, h: HtmlBuilder<Message>): Html =>
  Button.view(
    {
      onClick: Message.ClickedAddTask({ columnId: inputs.columnId }),
      toView: attributes =>
        h.button(
          [
            ...attributes.button,
            h.Id(addTaskButtonId(inputs.columnId)),
            h.Class(styles.addTask),
            h.AriaLabel(`Add Task to ${inputs.columnName}`),
          ],
          ['+ Add Task'],
        ),
    },
    h,
  )

const titleFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  textFieldView(
    {
      id: TITLE_INPUT_ID,
      label: 'Title',
      type: 'text',
      autocomplete: 'off',
      value: open.title,
      onInput: value => Message.UpdatedTitle({ value }),
      onEscape: Message.CancelledNewTask(),
    },
    h,
  )

const descriptionFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  textareaFieldView(
    {
      id: DESCRIPTION_INPUT_ID,
      label: 'Description (optional)',
      value: open.description,
      rows: 3,
      onInput: value => Message.UpdatedDescription({ value }),
      onEscape: Message.CancelledNewTask(),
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
  open: OpenModel,
  projects: ReadonlyArray<Project>,
): string =>
  Option.match(open.maybeProjectId, {
    onNone: () => '',
    onSome: projectId => projectName(projects, projectId),
  })

/**
 * The Projects whose name contains what was typed, ignoring case. While the
 * input still shows the chosen Project, every Project is offered.
 */
const matchingProjects = (
  open: OpenModel,
  projects: ReadonlyArray<Project>,
): ReadonlyArray<Project> => {
  const query = String.toLowerCase(String.trim(open.projectPicker.inputValue))
  if (
    String.isEmpty(query) ||
    open.projectPicker.inputValue === selectedProjectName(open, projects)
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
  open: OpenModel,
  projects: ReadonlyArray<Project>,
  h: HtmlBuilder<Message>,
): Html => {
  const matching = matchingProjects(open, projects)
  return h.div(
    [h.Class(formStyles.field)],
    [
      projectLabelView(h),
      h.submodel({
        slotId: PROJECT_PICKER_ID,
        model: open.projectPicker,
        view: ProjectPicker.view,
        viewInputs: {
          items: Array.map(matching, project => project.id),
          maybeSelectedValue: open.maybeProjectId,
          restingInputValue: selectedProjectName(open, projects),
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

const projectFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  AsyncData.matchData(open.projectChoices, {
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
        onNonEmpty: projects => projectPickerView(open, projects, h),
      }),
  })

const formView = (
  open: OpenModel,
  inputs: ViewInputs,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [
      h.Class(styles.form),
      h.AriaLabel(`New Task in ${inputs.columnName}`),
      h.OnSubmit(Message.SubmittedForm()),
    ],
    [
      submissionErrorView(open.submission, h, errorTexts),
      titleFieldView(open, h),
      descriptionFieldView(open, h),
      projectFieldView(open, h),
      h.div(
        [h.Class(styles.actions)],
        [
          Button.view(
            {
              onClick: Message.CancelledNewTask(),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(formStyles.secondaryButton)],
                  ['Cancel'],
                ),
            },
            h,
          ),
          submitButtonView(
            isSubmitting(open.submission) ? 'Adding…' : 'Add Task',
            !canSubmit(open),
            h,
          ),
        ],
      ),
    ],
  )

/** Adds a Task to the bottom of a Column. */
export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, inputs, h) =>
    Model.match(model, {
      Closed: () => addTaskButtonView(inputs, h),
      Open: open =>
        open.columnId === inputs.columnId
          ? formView(open, inputs, h)
          : addTaskButtonView(inputs, h),
    }),
)
