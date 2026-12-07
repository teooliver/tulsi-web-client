import { Array, Equal, Option, String, flow, pipe } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder, childAttributes } from 'foldkit/html'

import { Button, Combobox, Input, Textarea } from '@foldkit/ui'

import { ApiError } from '../../../../api/client'
import { type Project } from '../../../../api/generated'
import {
  formErrorView,
  formStyles,
  submitButtonView,
} from '../../../../ui/form'
import {
  NETWORK_ERROR,
  Submission,
  UNEXPECTED_ERROR,
  isSubmitting,
} from '../../../../ui/submission'
import { Message } from './message'
import {
  DESCRIPTION_INPUT_ID,
  Model,
  PROJECT_PICKER_ID,
  ProjectChoices,
  ProjectPicker,
  TITLE_INPUT_ID,
  addTaskButtonId,
} from './model'
import { canSubmit } from './update'
import styles from './view.module.css'

// VIEW

type OpenModel = typeof Model.Open.Type

/** The Column whose New Task button or form this is. */
export type ViewInputs = Readonly<{ columnId: string; columnName: string }>

const errorMessage = (error: ApiError): string =>
  ApiError.match(error, {
    BadRequest: ({ message }) => message,
    NetworkError: () => NETWORK_ERROR,
    Unauthorized: () => UNEXPECTED_ERROR,
    NotFound: () => 'This Column no longer exists.',
    Conflict: () => UNEXPECTED_ERROR,
    ServerError: () => UNEXPECTED_ERROR,
    InvalidResponse: () => UNEXPECTED_ERROR,
  })

const cancelOnEscape = flow(
  Option.liftPredicate(Equal.equals('Escape')),
  Option.map(() => Message.CancelledNewTask()),
)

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
  Input.view(
    {
      id: TITLE_INPUT_ID,
      name: TITLE_INPUT_ID,
      value: open.title,
      onInput: value => Message.UpdatedTitle({ value }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Title'],
            ),
            h.input([
              ...attributes.input,
              h.Autocomplete('off'),
              h.Class(formStyles.input),
              h.OnKeyDownPreventDefault(cancelOnEscape),
            ]),
          ],
        ),
    },
    h,
  )

const descriptionFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  Textarea.view(
    {
      id: DESCRIPTION_INPUT_ID,
      name: DESCRIPTION_INPUT_ID,
      value: open.description,
      rows: 3,
      onInput: value => Message.UpdatedDescription({ value }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Description (optional)'],
            ),
            h.textarea([
              ...attributes.textarea,
              h.Class(`${formStyles.input} ${formStyles.textarea}`),
              h.OnKeyDownPreventDefault(cancelOnEscape),
            ]),
          ],
        ),
    },
    h,
  )

// PROJECT

const PROJECT_LABEL = 'Project (optional)'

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
  ProjectChoices.match(open.projectChoices, {
    Loading: () => projectNoteView('Loading Projects…', h),
    Failed: () =>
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
    Loaded: ({ projects }) =>
      Array.match(projects, {
        onEmpty: () => projectNoteView('There are no Projects yet.', h),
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
      Submission.match(open.submission, {
        Failed: ({ error }) => formErrorView(errorMessage(error), h),
        Idle: () => h.empty,
        Submitting: () => h.empty,
      }),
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
