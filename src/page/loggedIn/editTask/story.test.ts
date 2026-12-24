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

import { ApiError } from '../../../api/client'
import { type Label, type Project, type Task } from '../../../api/generated'
import {
  ada,
  assignedWriteSpec,
  done,
  grace,
  inProgress,
  launch,
  roadmap,
  toDo,
  urgent,
} from '../../../testing/fixture'
import { ProjectChoices, withProjectChoices } from '../taskForm'
import {
  FetchChoices,
  FetchProjects,
  FocusCancelButton,
  FocusKeepEditing,
  SaveTask,
} from './command'
import { Message, OutMessage } from './message'
import {
  Choices,
  ChoicesData,
  FailedLabelChange,
  type Form,
  Mode,
  Model,
  Saving,
  canSave,
  currentValues,
  formFor,
  hasUnsavedChanges,
  init,
  isOpen,
} from './model'
import { update } from './update'

const blocked: Label = {
  ...urgent,
  id: '7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a71',
  name: 'Blocked',
}

const beta: Project = {
  ...launch,
  id: '3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c61',
  name: 'Beta',
}

/** Assigned to Grace, in the Launch Project and the To do Column. */
const task: Task = { ...assignedWriteSpec, column_id: toDo.column.id }

const choices = Choices.make({
  users: [ada, grace],
  labels: [urgent, blocked],
  boardsWithColumns: [
    {
      board: roadmap,
      columns: [toDo.column, inProgress.column, done.column],
    },
  ],
})

/** The form for `task` with the Blocked Label, its choices loaded. */
const loadedForm = (): Form =>
  modifyFields(formFor(task, [blocked.id]), {
    project: project =>
      withProjectChoices(
        project,
        ProjectChoices.Success({ data: [launch, beta] }),
      ),
    choices: () => ChoicesData.Success({ data: choices }),
  })

const openOn = (form: Form): Model =>
  modifyFields(init(), {
    drawer: drawer => Dialog.open(drawer).model,
    maybeForm: () => Option.some(form),
  })

const closedAfter = (form: Form): Model =>
  modifyFields(init(), { maybeForm: () => Option.some(form) })

const formOf = (editTask: Model): Form => Option.getOrThrow(editTask.maybeForm)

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

const requestedClose = Message.GotDrawerMessage({
  message: Dialog.Message.RequestedClose(),
})

const renamed = (form: Form, title = 'Write the full spec'): Form =>
  modifyFields(form, { title: () => title })

describe('opening the drawer', () => {
  test('focuses the Edit button, then opens on the Task and fetches the choices', () => {
    story(
      update,
      given(init()),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      message(
        Message.CompletedFocusEditButton({ task, labelIds: [blocked.id] }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(model.maybeForm).toEqual(
          Option.some(formFor(task, [blocked.id])),
        )
        expect(currentValues(formOf(model))).toEqual({
          title: task.title,
          description: task.description,
          maybeProjectId: Option.some(launch.id),
          maybeAssigneeId: Option.some(grace.id),
          maybeColumnId: Option.some(toDo.column.id),
          maybeEstimate: Option.none(),
          labelIds: [blocked.id],
        })
      }),
      Command.resolveAll(
        [FetchProjects, Message.SucceededFetchProjects({ projects: [launch] })],
        [FetchChoices, Message.SucceededFetchChoices({ choices })],
      ),
      openedDrawer,
      model(model => {
        expect(formOf(model).choices).toEqual(
          ChoicesData.Success({ data: choices }),
        )
      }),
    )
  })

  test('opening it again starts from the Task, forgetting earlier changes', () => {
    story(
      update,
      given(closedAfter(renamed(loadedForm()))),
      message(Message.CompletedFocusEditButton({ task, labelIds: [] })),
      model(model => {
        expect(model.maybeForm).toEqual(Option.some(formFor(task, [])))
      }),
      Command.resolveAll(
        [FetchProjects, Message.SucceededFetchProjects({ projects: [] })],
        [FetchChoices, Message.SucceededFetchChoices({ choices })],
      ),
      openedDrawer,
    )
  })

  test('the choices that could not be fetched can be fetched again', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(Message.FailedFetchChoices({ error: ApiError.ServerError() })),
      model(model => {
        expect(formOf(model).choices).toEqual(
          ChoicesData.Failure({ error: ApiError.ServerError() }),
        )
      }),
      message(Message.ClickedRetryFetchChoices()),
      Command.expectExact(FetchChoices()),
      Command.resolve(FetchChoices, Message.SucceededFetchChoices({ choices })),
      model(model => {
        expect(formOf(model).choices).toEqual(
          ChoicesData.Success({ data: choices }),
        )
      }),
    )
  })
})

describe('Save', () => {
  test('is disabled until something changes', () => {
    expect(canSave(loadedForm())).toBe(false)
    expect(canSave(renamed(loadedForm()))).toBe(true)
    expect(canSave(renamed(loadedForm(), `  ${task.title} `))).toBe(false)
  })

  test('is disabled while the title is empty', () => {
    expect(canSave(renamed(loadedForm(), '   '))).toBe(false)
    story(
      update,
      given(openOn(renamed(loadedForm(), '   '))),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    )
  })

  test('is disabled while saving', () => {
    expect(
      canSave(
        modifyFields(renamed(loadedForm()), {
          saving: () => Saving.Saving({ values: currentValues(loadedForm()) }),
        }),
      ),
    ).toBe(false)
  })
})

describe('what a save sends', () => {
  test('only the changed title and description, without surrounding whitespace', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(Message.UpdatedTitle({ value: ' Write the full spec ' })),
      message(Message.UpdatedDescription({ value: ' New scope ' })),
      message(Message.SubmittedForm()),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: {
            title: 'Write the full spec',
            description: 'New scope',
          },
          attachLabelIds: [],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      closedDrawer(2),
    )
  })

  test('another Project, Assignee and Column', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(
        Message.GotProjectPickerMessage({
          message: Combobox.Message.SelectedItem({
            item: beta.id,
            displayText: beta.name,
            wasSelected: false,
          }),
        }),
      ),
      Command.resolve(
        Combobox.FocusInput,
        Combobox.Message.CompletedFocusInput(),
      ),
      message(Message.SelectedAssignee({ maybeUserId: Option.some(ada.id) })),
      message(Message.SelectedColumn({ columnId: done.column.id })),
      message(Message.SubmittedForm()),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: {
            project_id: beta.id,
            assigned_to: ada.id,
            column_id: done.column.id,
          },
          attachLabelIds: [],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      closedDrawer(2),
    )
  })

  test('"No one" takes the Assignee away', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(Message.SelectedAssignee({ maybeUserId: Option.none() })),
      message(Message.SubmittedForm()),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: { assigned_to: null },
          attachLabelIds: [],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      closedDrawer(2),
    )
  })

  test.each([
    ['sets', null, 3],
    ['changes', 3, 1.5],
    ['clears', 3, null],
  ] as const)('%s the estimate', (_case, before, after) => {
    story(
      update,
      given(openOn(formFor({ ...task, estimate: before }, [blocked.id]))),
      message(
        Message.UpdatedEstimate({ value: after === null ? '' : `${after}` }),
      ),
      message(Message.SubmittedForm()),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: { estimate: after },
          attachLabelIds: [],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      closedDrawer(2),
    )
  })

  test('typing the same estimate again changes nothing', () => {
    const form = formFor({ ...task, estimate: 3 }, [blocked.id])
    const { model: editTask } = update(
      openOn(form),
      Message.UpdatedEstimate({ value: '3.0' }),
    )
    expect(canSave(formOf(editTask))).toBe(false)
  })

  test('an invalid estimate cannot be saved, but closing asks about it', () => {
    const { model: editTask } = update(
      openOn(formFor(task, [blocked.id])),
      Message.UpdatedEstimate({ value: '-1' }),
    )
    expect(canSave(formOf(editTask))).toBe(false)
    expect(hasUnsavedChanges(formOf(editTask))).toBe(true)
  })

  test('the Labels to attach and detach', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(Message.ToggledLabel({ labelId: urgent.id, isChecked: true })),
      message(Message.ToggledLabel({ labelId: blocked.id, isChecked: false })),
      message(Message.SubmittedForm()),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: {},
          attachLabelIds: [urgent.id],
          detachLabelIds: [blocked.id],
        }),
      ),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      closedDrawer(2),
    )
  })

  test('changing a field back to its saved value is no change', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(Message.SelectedColumn({ columnId: done.column.id })),
      message(Message.SelectedColumn({ columnId: toDo.column.id })),
      message(Message.ToggledLabel({ labelId: urgent.id, isChecked: true })),
      message(Message.ToggledLabel({ labelId: urgent.id, isChecked: false })),
      model(model => {
        expect(canSave(formOf(model))).toBe(false)
      }),
    )
  })
})

describe('saving', () => {
  const savedTask: Task = { ...task, title: 'Write the full spec' }

  test('a save closes the drawer and reports the saved Task', () => {
    story(
      update,
      given(openOn(renamed(loadedForm()))),
      message(Message.SubmittedForm()),
      model(model => {
        expect(formOf(model).saving).toEqual(
          Saving.Saving({ values: currentValues(renamed(loadedForm())) }),
        )
      }),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
        }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      expectOutMessage(
        OutMessage.SavedTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
        }),
      ),
      closedDrawer(2),
    )
  })

  test('a failed save keeps the drawer open with the changes and the error', () => {
    story(
      update,
      given(openOn(renamed(loadedForm()))),
      message(Message.SubmittedForm()),
      Command.resolve(
        SaveTask,
        Message.FailedSaveTask({
          taskId: task.id,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model).title).toBe('Write the full spec')
        expect(formOf(model).saving).toEqual(
          Saving.Failed({ error: ApiError.NetworkError() }),
        )
        expect(canSave(formOf(model))).toBe(true)
      }),
      expectNoOutMessage(),
    )
  })

  test('after a partly failed save, only the failed Label changes are left to save', () => {
    const failedAttach = FailedLabelChange.make({
      labelId: urgent.id,
      labelChange: 'Attach',
      error: ApiError.ServerError(),
    })
    story(
      update,
      given(openOn(renamed(loadedForm()))),
      message(Message.ToggledLabel({ labelId: urgent.id, isChecked: true })),
      message(Message.ToggledLabel({ labelId: blocked.id, isChecked: false })),
      message(Message.SubmittedForm()),
      Command.resolve(
        SaveTask,
        Message.PartlyFailedSaveTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
          failedLabelChanges: [failedAttach],
        }),
      ),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model).saving).toEqual(
          Saving.PartlySaved({ failedLabelChanges: [failedAttach] }),
        )
        expect(formOf(model).saved.title).toBe('Write the full spec')
        expect(formOf(model).saved.labelIds).toEqual([])
        expect(formOf(model).labelIds).toEqual([urgent.id])
      }),
      expectOutMessage(
        OutMessage.SavedTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
        }),
      ),
      message(Message.SubmittedForm()),
      Command.expectExact(
        SaveTask({
          taskId: task.id,
          taskChanges: {},
          attachLabelIds: [urgent.id],
          detachLabelIds: [],
        }),
      ),
      Command.resolve(
        SaveTask,
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.none(),
        }),
      ),
      closedDrawer(2),
    )
  })

  test('a Task saved after the drawer was closed is still reported', () => {
    const closed = closedAfter(
      modifyFields(renamed(loadedForm()), {
        saving: () =>
          Saving.Saving({ values: currentValues(renamed(loadedForm())) }),
      }),
    )
    story(
      update,
      given(closed),
      message(
        Message.SucceededSaveTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
        }),
      ),
      model(model => {
        expect(model).toEqual(closed)
      }),
      expectOutMessage(
        OutMessage.SavedTask({
          taskId: task.id,
          maybeTask: Option.some(savedTask),
        }),
      ),
    )
  })
})

describe('closing the drawer', () => {
  test('without changes, closes it straight away', () => {
    story(
      update,
      given(openOn(loadedForm())),
      message(requestedClose),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      closedDrawer(2),
    )
  })

  test('with changes, asks before throwing them away', () => {
    story(
      update,
      given(openOn(renamed(loadedForm()))),
      message(requestedClose),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model).mode).toEqual(Mode.ConfirmingDiscard())
      }),
      Command.expectExact(FocusKeepEditing()),
      Command.resolve(FocusKeepEditing, Message.CompletedFocusKeepEditing()),
      message(Message.ClickedDiscardChanges()),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      closedDrawer(2),
    )
  })

  test('Keep editing goes back to the form with the changes', () => {
    story(
      update,
      given(openOn(renamed(loadedForm()))),
      message(Message.ClickedCancel()),
      Command.resolve(FocusKeepEditing, Message.CompletedFocusKeepEditing()),
      message(Message.ClickedKeepEditing()),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model).mode).toEqual(Mode.Editing())
        expect(formOf(model).title).toBe('Write the full spec')
      }),
      Command.expectExact(FocusCancelButton()),
      Command.resolve(FocusCancelButton, Message.CompletedFocusCancelButton()),
    )
  })

  test('Escape while asking goes back to the form', () => {
    story(
      update,
      given(
        openOn(
          modifyFields(renamed(loadedForm()), {
            mode: () => Mode.ConfirmingDiscard(),
          }),
        ),
      ),
      message(requestedClose),
      model(model => {
        expect(isOpen(model)).toBe(true)
        expect(formOf(model).mode).toEqual(Mode.Editing())
      }),
      Command.resolve(FocusCancelButton, Message.CompletedFocusCancelButton()),
    )
  })

  test('while saving, closes it without asking', () => {
    story(
      update,
      given(
        openOn(
          modifyFields(renamed(loadedForm()), {
            saving: () =>
              Saving.Saving({ values: currentValues(renamed(loadedForm())) }),
          }),
        ),
      ),
      message(requestedClose),
      model(model => {
        expect(isOpen(model)).toBe(false)
      }),
      closedDrawer(2),
    )
  })
})
