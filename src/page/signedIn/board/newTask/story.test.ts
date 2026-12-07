import { Option } from 'effect'
import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Combobox } from '@foldkit/ui'

import { ApiError } from '../../../../api/client'
import { type Project } from '../../../../api/generated'
import {
  adaSession,
  inProgress,
  launch,
  toDo,
  writeSpec,
} from '../../../../testing/fixture'
import { Submission } from '../../../../ui/submission'
import {
  CreateTask,
  FetchProjects,
  FocusAddTaskButton,
  FocusTitleInput,
} from './command'
import { Message, OutMessage } from './message'
import { Model, ProjectChoices, init, initProjectPicker } from './model'
import { update as updateNewTask } from './update'

const update = (newTask: Model, newTaskMessage: Message) =>
  updateNewTask(newTask, newTaskMessage, adaSession.token)

const openIn = (
  columnId: string,
  title: string,
  description = '',
  submission: Submission = Submission.Idle(),
): Model =>
  Model.Open({
    columnId,
    title,
    description,
    projectChoices: ProjectChoices.Loading(),
    projectPicker: initProjectPicker(),
    maybeProjectId: Option.none(),
    submission,
  })

type OpenModel = typeof Model.Open.Type

const withProjects = (
  open: OpenModel,
  projects: ReadonlyArray<Project>,
): OpenModel =>
  modifyFields(open, {
    projectChoices: () => ProjectChoices.Loaded({ projects }),
  })

const beta: Project = {
  ...launch,
  id: '3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c61',
  name: 'Beta',
}

const toDoWithProjects = withProjects(
  Model.Open.make({
    columnId: toDo.column.id,
    title: 'Write the spec',
    description: '',
    projectChoices: ProjectChoices.Loading(),
    projectPicker: initProjectPicker(),
    maybeProjectId: Option.none(),
    submission: Submission.Idle(),
  }),
  [launch, beta],
)

const resolvePickerFocus = Command.resolve(
  Combobox.FocusInput,
  Combobox.Message.CompletedFocusInput(),
)

const pickedProject = (projectId: string, displayText: string) =>
  Message.GotProjectPickerMessage({
    message: Combobox.Message.SelectedItem({
      item: projectId,
      displayText,
      wasSelected: false,
    }),
  })

const submittingInToDo = openIn(
  toDo.column.id,
  'Write the spec',
  '',
  Submission.Submitting(),
)

describe('new Task', () => {
  test('opening the form in a Column focuses its title and fetches the Projects', () => {
    story(
      update,
      given(init()),
      message(Message.ClickedAddTask({ columnId: toDo.column.id })),
      model(model => {
        expect(model).toEqual(openIn(toDo.column.id, ''))
      }),
      Command.expectExact(
        FocusTitleInput,
        FetchProjects({ token: adaSession.token }),
      ),
      Command.resolve(FocusTitleInput, Message.CompletedFocusTitleInput()),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [launch] }),
      ),
      model(model => {
        expect(model._tag === 'Open' && model.projectChoices).toEqual(
          ProjectChoices.Loaded({ projects: [launch] }),
        )
      }),
    )
  })

  test('opening the form in another Column starts it afresh there', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Half written')),
      message(Message.ClickedAddTask({ columnId: inProgress.column.id })),
      model(model => {
        expect(model).toEqual(openIn(inProgress.column.id, ''))
      }),
      Command.resolve(FocusTitleInput, Message.CompletedFocusTitleInput()),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [] }),
      ),
    )
  })

  test('a Task needs a title', () => {
    story(
      update,
      given(openIn(toDo.column.id, '  ', 'Only a description')),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('a new Task goes into its Column, and the form closes', () => {
    story(
      update,
      given(openIn(toDo.column.id, ' Write the spec ', ' Agree on scope ')),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          token: adaSession.token,
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: 'Agree on scope',
          projectId: null,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      expectOutMessage(
        OutMessage.CreatedTask({ columnId: toDo.column.id, task: writeSpec }),
      ),
      Command.expectExact(FocusAddTaskButton({ columnId: toDo.column.id })),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('an empty description is sent as no description', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Write the spec', '   ')),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          token: adaSession.token,
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: null,
          projectId: null,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('a failed create keeps what was typed so it can be sent again', () => {
    story(
      update,
      given(submittingInToDo),
      message(
        Message.FailedCreateTask({
          columnId: toDo.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(
          openIn(
            toDo.column.id,
            'Write the spec',
            '',
            Submission.Failed({ error: ApiError.ServerError() }),
          ),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a failure for a form since moved to another Column is ignored', () => {
    const submittingInProgress = openIn(
      inProgress.column.id,
      'Build the sidebar',
      '',
      Submission.Submitting(),
    )
    story(
      update,
      given(submittingInProgress),
      message(
        Message.FailedCreateTask({
          columnId: toDo.column.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(submittingInProgress)
      }),
    )
  })

  test('a rejected Session expires the Session', () => {
    story(
      update,
      given(submittingInToDo),
      message(
        Message.FailedCreateTask({
          columnId: toDo.column.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

  test('cancelling closes the form', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Write the spec')),
      message(Message.CancelledNewTask()),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      Command.expectExact(FocusAddTaskButton({ columnId: toDo.column.id })),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('a picked Project goes with the new Task', () => {
    story(
      update,
      given(toDoWithProjects),
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      model(model => {
        expect(model._tag === 'Open' && model.maybeProjectId).toEqual(
          Option.some(launch.id),
        )
      }),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          token: adaSession.token,
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: null,
          projectId: launch.id,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      Command.resolve(
        FocusAddTaskButton,
        Message.CompletedFocusAddTaskButton(),
      ),
    )
  })

  test('picking another Project replaces the first', () => {
    story(
      update,
      given(toDoWithProjects),
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      message(pickedProject(beta.id, beta.name)),
      resolvePickerFocus,
      model(model => {
        expect(model._tag === 'Open' && model.maybeProjectId).toEqual(
          Option.some(beta.id),
        )
      }),
    )
  })

  test('picking the chosen Project again leaves the Task without one', () => {
    story(
      update,
      given(toDoWithProjects),
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      model(model => {
        expect(model._tag === 'Open' && model.maybeProjectId).toEqual(
          Option.none(),
        )
      }),
    )
  })

  test('clearing the picker leaves the Task without a Project', () => {
    story(
      update,
      given(toDoWithProjects),
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      message(
        Message.GotProjectPickerMessage({
          message: Combobox.Message.UpdatedInputValue({ value: '' }),
        }),
      ),
      message(
        Message.GotProjectPickerMessage({
          message: Combobox.Message.Closed({
            restingInputValue: launch.name,
            isClearable: true,
          }),
        }),
      ),
      resolvePickerFocus,
      model(model => {
        expect(model._tag === 'Open' && model.maybeProjectId).toEqual(
          Option.none(),
        )
      }),
    )
  })

  test('Projects that could not be fetched can be fetched again', () => {
    story(
      update,
      given(openIn(toDo.column.id, 'Write the spec')),
      message(Message.FailedFetchProjects({ error: ApiError.ServerError() })),
      model(model => {
        expect(model._tag === 'Open' && model.projectChoices).toEqual(
          ProjectChoices.Failed({ error: ApiError.ServerError() }),
        )
      }),
      expectNoOutMessage(),
      message(Message.ClickedRetryFetchProjects()),
      model(model => {
        expect(model._tag === 'Open' && model.projectChoices).toEqual(
          ProjectChoices.Loading(),
        )
      }),
      Command.expectExact(FetchProjects({ token: adaSession.token })),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [launch] }),
      ),
      model(model => {
        expect(model._tag === 'Open' && model.title).toBe('Write the spec')
      }),
    )
  })

  test('a rejected Session while fetching Projects expires the Session', () => {
    story(
      update,
      given(openIn(toDo.column.id, '')),
      message(Message.FailedFetchProjects({ error: ApiError.Unauthorized() })),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })

  test('Projects that arrive after the form closed are ignored', () => {
    story(
      update,
      given(init()),
      message(Message.SucceededFetchProjects({ projects: [launch] })),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
    )
  })

  test('a Task created after the form was closed is still reported', () => {
    story(
      update,
      given(init()),
      message(
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      model(model => {
        expect(model).toEqual(Model.Closed())
      }),
      expectOutMessage(
        OutMessage.CreatedTask({ columnId: toDo.column.id, task: writeSpec }),
      ),
    )
  })
})
