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

import { Animation, Combobox, Dialog } from '@foldkit/ui'

import { ApiError } from '../../../../api/client'
import { type Project } from '../../../../api/generated'
import {
  inProgress,
  launch,
  toDo,
  writeSpec,
} from '../../../../testing/fixture'
import { Submission } from '../../../../ui/submission'
import { ProjectChoices, withProjectChoices } from '../../taskForm'
import { CreateTask, FetchProjects, FocusNewTaskButton } from './command'
import { Message, OutMessage } from './message'
import { type Form, Model, emptyForm, init, isOpen } from './model'
import { open, update as updateNewTask } from './update'

const update = (newTask: Model, newTaskMessage: Message) =>
  updateNewTask(newTask, newTaskMessage)

const formIn = (
  columnId: string,
  title: string,
  description = '',
  submission: Submission = Submission.Idle(),
): Form =>
  modifyFields(emptyForm(columnId), {
    title: () => title,
    description: () => description,
    submission: () => submission,
  })

const withLaunch = (form: Form): Form =>
  modifyFields(form, {
    project: project =>
      modifyFields(project, { maybeProjectId: () => Option.some(launch.id) }),
  })

const withProjects = (form: Form, projects: ReadonlyArray<Project>): Form =>
  modifyFields(form, {
    project: project =>
      withProjectChoices(project, ProjectChoices.Success({ data: projects })),
  })

/** The drawer, open on the given form. */
const openOn = (form: Form): Model =>
  modifyFields(init(), {
    drawer: drawer => Dialog.open(drawer).model,
    maybeForm: () => Option.some(form),
  })

/** The drawer, closed after showing the given form. */
const closedAfter = (form: Form): Model =>
  modifyFields(init(), { maybeForm: () => Option.some(form) })

const formOf = (newTask: Model): Option.Option<Form> => newTask.maybeForm

const beta: Project = {
  ...launch,
  id: '3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c61',
  name: 'Beta',
}

const toDoWithProjects = withProjects(
  formIn(toDo.column.id, 'Write the spec'),
  [launch, beta],
)

const openedDrawer = Command.resolveAll(
  [Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()],
  [
    Animation.WaitForPaint,
    Animation.Message.CompletedWaitForPaint({ generation: 1 }),
  ],
  [
    Animation.WaitForAnimationSettled,
    Animation.Message.EndedAnimation({ generation: 1 }),
  ],
)

const closedDrawer = (generation: number) =>
  Command.resolveAll(
    [
      Animation.WaitForPaint,
      Animation.Message.CompletedWaitForPaint({ generation }),
    ],
    [
      Animation.WaitForAnimationSettled,
      Animation.Message.EndedAnimation({ generation }),
    ],
    [Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()],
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

describe('opening the drawer', () => {
  test('focuses the New Task button, then opens on an empty form and fetches the Projects', () => {
    story(
      update,
      given(init()),
      message(Message.ClickedNewTask({ columnId: toDo.column.id })),
      Command.expectExact(FocusNewTaskButton({ columnId: toDo.column.id })),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      Command.resolve(
        FocusNewTaskButton,
        Message.CompletedFocusNewTaskButton({ columnId: toDo.column.id }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model)).toEqual(Option.some(emptyForm(toDo.column.id)))
      }),
      Command.expectHas(FetchProjects()),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [launch] }),
      ),
      openedDrawer,
      model(model => {
        expect(
          Option.map(formOf(model), ({ project }) => project.choices),
        ).toEqual(Option.some(ProjectChoices.Success({ data: [launch] })))
      }),
    )
  })

  test('starts a new form each time, forgetting earlier picks', () => {
    story(
      update,
      given(
        closedAfter(
          withLaunch(
            modifyFields(formIn(inProgress.column.id, 'Half written'), {
              description: () => 'Some notes',
            }),
          ),
        ),
      ),
      message(Message.ClickedNewTask({ columnId: toDo.column.id })),
      Command.resolve(
        FocusNewTaskButton,
        Message.CompletedFocusNewTaskButton({ columnId: toDo.column.id }),
      ),
      model(model => {
        expect(formOf(model)).toEqual(Option.some(emptyForm(toDo.column.id)))
      }),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [] }),
      ),
      openedDrawer,
    )
  })

  test('opening the drawer while it is open keeps what was typed', () => {
    const typed = openOn(formIn(inProgress.column.id, 'Half written'))
    expect(open(typed, toDo.column.id)).toEqual({ model: typed })
    story(
      update,
      given(typed),
      message(
        Message.CompletedFocusNewTaskButton({ columnId: toDo.column.id }),
      ),
      model(model => {
        expect(model).toEqual(typed)
      }),
      Command.expectNone(),
    )
  })
})

describe('sending the form', () => {
  test('a Task needs a title', () => {
    story(
      update,
      given(
        openOn(withLaunch(formIn(toDo.column.id, '  ', 'Only a description'))),
      ),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('a Task needs a Project', () => {
    story(
      update,
      given(openOn(formIn(toDo.column.id, 'Write the spec'))),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('a new Task goes into the picked Column, and the drawer closes', () => {
    story(
      update,
      given(
        openOn(
          withLaunch(
            formIn(toDo.column.id, ' Write the spec ', ' Agree on scope '),
          ),
        ),
      ),
      message(Message.SelectedColumn({ columnId: inProgress.column.id })),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          columnId: inProgress.column.id,
          title: 'Write the spec',
          description: 'Agree on scope',
          projectId: launch.id,
          estimate: null,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: inProgress.column.id,
          task: writeSpec,
        }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      expectOutMessage(
        OutMessage.CreatedTask({
          columnId: inProgress.column.id,
          task: writeSpec,
        }),
      ),
      closedDrawer(2),
    )
  })

  test('an empty description is sent as no description', () => {
    story(
      update,
      given(
        openOn(withLaunch(formIn(toDo.column.id, 'Write the spec', '   '))),
      ),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: null,
          projectId: launch.id,
          estimate: null,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      closedDrawer(2),
    )
  })

  test('the typed estimate is sent, and can be taken back', () => {
    const picked = Message.UpdatedEstimate({ value: '0.5' })
    const cleared = Message.UpdatedEstimate({ value: '' })
    const filledIn = openOn(withLaunch(formIn(toDo.column.id, 'Ship it')))
    const estimateIn = (newTask: Model) =>
      Option.map(formOf(newTask), ({ estimate }) => estimate)

    const { model: withEstimate } = update(filledIn, picked)
    expect(estimateIn(withEstimate)).toEqual(Option.some('0.5'))
    expect(estimateIn(update(withEstimate, cleared).model)).toEqual(
      Option.some(''),
    )
    story(
      update,
      given(withEstimate),
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          columnId: toDo.column.id,
          title: 'Ship it',
          description: null,
          projectId: launch.id,
          estimate: 0.5,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      closedDrawer(2),
    )
  })

  test('a Task with an invalid estimate is not sent', () => {
    story(
      update,
      given(openOn(withLaunch(formIn(toDo.column.id, 'Ship it')))),
      message(Message.UpdatedEstimate({ value: '-1' })),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('a failed create keeps the drawer open with what was typed', () => {
    story(
      update,
      given(
        openOn(
          formIn(
            toDo.column.id,
            'Write the spec',
            'Agree on scope',
            Submission.Submitting(),
          ),
        ),
      ),
      message(Message.FailedCreateTask({ error: ApiError.ServerError() })),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model)).toEqual(
          Option.some(
            formIn(
              toDo.column.id,
              'Write the spec',
              'Agree on scope',
              Submission.Failed({ error: ApiError.ServerError() }),
            ),
          ),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a Task created after the drawer was closed is still reported', () => {
    const closed = closedAfter(
      formIn(toDo.column.id, 'Write the spec', '', Submission.Submitting()),
    )
    story(
      update,
      given(closed),
      message(
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      model(model => {
        expect(model).toEqual(closed)
      }),
      expectOutMessage(
        OutMessage.CreatedTask({ columnId: toDo.column.id, task: writeSpec }),
      ),
    )
  })
})

describe('closing the drawer', () => {
  test('closes it without creating a Task', () => {
    story(
      update,
      given(openOn(withLaunch(formIn(toDo.column.id, 'Write the spec')))),
      message(
        Message.GotDrawerMessage({ message: Dialog.Message.RequestedClose() }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      expectNoOutMessage(),
      closedDrawer(2),
    )
  })

  test('Projects that arrive after the drawer closed are ignored', () => {
    const closed = closedAfter(formIn(toDo.column.id, 'Write the spec'))
    story(
      update,
      given(closed),
      message(Message.SucceededFetchProjects({ projects: [launch] })),
      model(model => {
        expect(model).toEqual(closed)
      }),
    )
  })
})

describe('picking a Project', () => {
  test('a picked Project goes with the new Task', () => {
    story(
      update,
      given(openOn(toDoWithProjects)),
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      message(Message.SubmittedForm()),
      Command.expectExact(
        CreateTask({
          columnId: toDo.column.id,
          title: 'Write the spec',
          description: null,
          projectId: launch.id,
          estimate: null,
        }),
      ),
      Command.resolve(
        CreateTask,
        Message.SucceededCreateTask({
          columnId: toDo.column.id,
          task: writeSpec,
        }),
      ),
      closedDrawer(2),
    )
  })

  test('picking another Project replaces the first', () => {
    story(
      update,
      given(openOn(toDoWithProjects)),
      message(pickedProject(launch.id, launch.name)),
      resolvePickerFocus,
      message(pickedProject(beta.id, beta.name)),
      resolvePickerFocus,
      model(model => {
        expect(
          Option.flatMap(formOf(model), form => form.project.maybeProjectId),
        ).toEqual(Option.some(beta.id))
      }),
    )
  })

  test('clearing the picker keeps the chosen Project', () => {
    story(
      update,
      given(openOn(toDoWithProjects)),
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
        expect(
          Option.flatMap(formOf(model), form => form.project.maybeProjectId),
        ).toEqual(Option.some(launch.id))
      }),
    )
  })

  test('Projects that could not be fetched can be fetched again', () => {
    story(
      update,
      given(openOn(formIn(toDo.column.id, 'Write the spec'))),
      message(Message.FailedFetchProjects({ error: ApiError.ServerError() })),
      model(model => {
        expect(
          Option.map(formOf(model), ({ project }) => project.choices),
        ).toEqual(
          Option.some(
            ProjectChoices.Failure({ error: ApiError.ServerError() }),
          ),
        )
      }),
      message(Message.ClickedRetryFetchProjects()),
      Command.expectExact(FetchProjects()),
      Command.resolve(
        FetchProjects,
        Message.SucceededFetchProjects({ projects: [launch] }),
      ),
      model(model => {
        expect(Option.map(formOf(model), ({ title }) => title)).toEqual(
          Option.some('Write the spec'),
        )
      }),
    )
  })
})
