import { Array, Option, Schema, String, pipe } from 'effect'
import { AsyncData, Update } from 'foldkit'
import { Html, HtmlBuilder, childAttributes } from 'foldkit/html'
import { modifyFields } from 'foldkit/struct'

import { Button, Combobox } from '@foldkit/ui'

import { Project } from '../../../api/generated'
import { projectsRouter } from '../../../route'
import { formStyles } from '../../../ui/form'
import { ApiData } from '../../../ui/remoteData'
import styles from './projectField.module.css'

// MODEL

/** The Projects a Task can go into, fetched each time a Task form opens. */
export const ProjectChoices = ApiData(Schema.Array(Project))
export type ProjectChoices = ApiData<ReadonlyArray<Project>>

/**
 * The Project field of a Task form: the Projects to pick from, the picker the
 * User searches them with, and the picked Project.
 */
export const ProjectField = Schema.Struct({
  choices: ProjectChoices.schema,
  picker: Combobox.Model,
  maybeProjectId: Schema.Option(Schema.String),
})
export type ProjectField = typeof ProjectField.Type

/** The single-select Combobox that picks a Project, by Project id. */
export const ProjectPicker = Combobox.create<string>()

/** A Project field waiting for its Projects, starting on the given pick. */
export const initProjectField = (
  pickerId: string,
  maybeProjectId: Option.Option<string>,
): ProjectField =>
  ProjectField.make({
    choices: ProjectChoices.Loading(),
    picker: Combobox.init({ id: pickerId }),
    maybeProjectId,
  })

/**
 * Sets the Projects to pick from. Once they arrive, a picker that starts on a
 * Project shows its name, unless the User has already typed in it.
 */
export const withProjectChoices = (
  field: ProjectField,
  choices: ProjectChoices,
): ProjectField =>
  modifyFields(field, {
    choices: () => choices,
    picker: picker =>
      pipe(
        Option.all({
          projects: AsyncData.getData(choices),
          projectId: field.maybeProjectId,
        }),
        Option.filter(
          () => String.isEmpty(picker.inputValue) && !picker.isOpen,
        ),
        Option.match({
          onNone: () => picker,
          onSome: ({ projects, projectId }) =>
            modifyFields(picker, {
              inputValue: () => projectName(projects, projectId),
            }),
        }),
      ),
  })

// UPDATE

const withMaybeProjectId = (
  field: ProjectField,
  maybeProjectId: Option.Option<string>,
): Update.Return<ProjectField, Combobox.Message> => ({
  model: modifyFields(field, { maybeProjectId: () => maybeProjectId }),
})

const foldPicker = Update.foldChild({
  update: ProjectPicker.update,
  read: (field: ProjectField) => Option.some(field.picker),
  write: (field: ProjectField, nextPicker: Combobox.Model): ProjectField =>
    modifyFields(field, { picker: () => nextPicker }),
  toParentMessage: (message: Combobox.Message): Combobox.Message => message,
  foldOutMessage: Combobox.OutMessage.match<
    Update.Step<ProjectField, Combobox.Message>,
    Combobox.OutMessage<string>
  >({
    Selected:
      ({ value }) =>
      stepField =>
        withMaybeProjectId(stepField, Option.some(value)),
    ClearedSelection: () => stepField =>
      withMaybeProjectId(stepField, Option.none()),
  }),
})

/** Handles the picker's Messages, keeping the picked Project in step. */
export const updateProjectField = (
  field: ProjectField,
  message: Combobox.Message,
): Update.Return<ProjectField, Combobox.Message> => foldPicker(field, message)

// VIEW

export type ProjectFieldViewConfig<Message> = Readonly<{
  field: ProjectField
  pickerId: string
  toParentMessage: (message: Combobox.Message) => Message
  onRetry: Message
  /** Text under the picker, such as what changing the Project does. */
  description?: string
}>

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
  field: ProjectField,
  projects: ReadonlyArray<Project>,
): string =>
  Option.match(field.maybeProjectId, {
    onNone: () => '',
    onSome: projectId => projectName(projects, projectId),
  })

/**
 * The Projects whose name contains what was typed, ignoring case. While the
 * input still shows the chosen Project, every Project is offered.
 */
const matchingProjects = (
  field: ProjectField,
  projects: ReadonlyArray<Project>,
): ReadonlyArray<Project> => {
  const query = String.toLowerCase(String.trim(field.picker.inputValue))
  if (
    String.isEmpty(query) ||
    field.picker.inputValue === selectedProjectName(field, projects)
  ) {
    return projects
  }
  return Array.filter(projects, project =>
    String.includes(query)(String.toLowerCase(project.name)),
  )
}

const projectNoteView = <Message>(
  text: string,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(formStyles.field)],
    [
      h.span([h.Class(formStyles.label)], [PROJECT_LABEL]),
      h.p([h.Class(styles.projectNote)], [text]),
    ],
  )

const noProjectsView = <Message>(h: HtmlBuilder<Message>): Html =>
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

const projectsFailedView = <Message>(
  config: ProjectFieldViewConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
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
              onClick: config.onRetry,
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
  )

const descriptionId = (pickerId: string): string => `${pickerId}-description`

const projectPickerView = <Message>(
  config: ProjectFieldViewConfig<Message>,
  projects: ReadonlyArray<Project>,
  h: HtmlBuilder<Message>,
): Html => {
  const { field, pickerId, description } = config
  const matching = matchingProjects(field, projects)
  return h.div(
    [h.Class(formStyles.field)],
    [
      h.label(
        [h.For(Combobox.inputId(pickerId)), h.Class(formStyles.label)],
        [PROJECT_LABEL],
      ),
      h.submodel({
        slotId: pickerId,
        model: field.picker,
        view: ProjectPicker.view,
        viewInputs: {
          items: Array.map(matching, project => project.id),
          maybeSelectedValue: field.maybeProjectId,
          restingInputValue: selectedProjectName(field, projects),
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
          inputAttributes: childAttributes([
            h.Class(formStyles.input),
            ...(description === undefined
              ? []
              : [h.AriaDescribedBy(descriptionId(pickerId))]),
          ]),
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
        toParentMessage: config.toParentMessage,
      }),
      Array.isReadonlyArrayEmpty(matching)
        ? h.p(
            [h.Role('status'), h.Class(styles.projectNote)],
            ['No Projects match.'],
          )
        : h.empty,
      description === undefined
        ? h.empty
        : h.p(
            [h.Id(descriptionId(pickerId)), h.Class(formStyles.description)],
            [description],
          ),
    ],
  )
}

/**
 * Picks a Project by searching their names, once the Projects are loaded. Says
 * so while they load, if they fail, or if there are none.
 */
export const projectFieldView = <Message>(
  config: ProjectFieldViewConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  AsyncData.matchData(config.field.choices, {
    onEmpty: () => projectNoteView('Loading Projects…', h),
    onFailure: () => projectsFailedView(config, h),
    onData: projects =>
      Array.match(projects, {
        onEmpty: () => noProjectsView(h),
        onNonEmpty: projects => projectPickerView(config, projects, h),
      }),
  })
