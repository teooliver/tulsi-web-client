import { Option } from 'effect'
import { AsyncData } from 'foldkit'
import {
  Command,
  Mount,
  Subscription,
  all,
  change,
  click,
  expect,
  expectAll,
  expectHandled,
  expectIgnored,
  focus,
  given,
  inside,
  keydown,
  label,
  pointerDown,
  role,
  scene,
  selector,
  submit,
  text,
  type,
  withViewInputs,
} from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { Animation, Combobox, Dialog, DragAndDrop, Popover } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { Task, type User } from '../../../api/generated'
import {
  ada,
  assignedWriteSpec,
  buildSidebar,
  done,
  grace,
  inProgress,
  launch,
  roadmap,
  toDo,
  writeSpec,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import * as BoardDetail from '../boardDetail'
import {
  FetchBoard,
  WaitBeforeBoardLoadingNotice,
} from '../boardDetail/command'
import { FetchUsers, MoveTask, NavigateToBoardTask } from './command'
import { Message } from './message'
import { FailedMove, type Model, init } from './model'
import * as NewTask from './newTask'
import {
  CreateTask,
  FetchProjects,
  FocusNewTaskButton,
} from './newTask/command'
import * as TaskDrag from './taskDrag'
import { update as boardUpdate, load, showSavedTask } from './update'
import { view as boardView } from './view'

const update = (model: Model, message: Message) => boardUpdate(model, message)

const viewIn = withViewInputs(boardView, { layout: 'Columns' })
const view = viewIn()

const withBoardDetail = (boardDetail: BoardDetail.Model): Model =>
  modifyFields(init(), { boardDetail: () => boardDetail })

const loadedRoadmap = withBoardDetail(
  RemoteData.loaded(roadmap.id, {
    board: roadmap,
    boardColumns: [toDo, inProgress],
  }),
)

/** "Write the spec" being dragged with the pointer, over no Column. */
const draggingWriteSpec = [
  TaskDrag.Message.PressedDraggable({
    itemId: writeSpec.id,
    containerId: toDo.column.id,
    index: 0,
    screenX: 100,
    screenY: 100,
  }),
  TaskDrag.Message.MovedPointer({
    screenX: 300,
    screenY: 100,
    clientX: 300,
    clientY: 100,
    maybeDropTarget: Option.none(),
  }),
].reduce(
  (taskDrag, message) => TaskDrag.update(taskDrag, message).model,
  TaskDrag.init(),
)

const fetchedProjects = (projects: ReadonlyArray<typeof launch>) =>
  Command.resolve(
    FetchProjects,
    NewTask.Message.SucceededFetchProjects({ projects }),
  )

const mountedProjectPicker = Mount.resolve(
  Combobox.AttachComboboxPreventBlur,
  Combobox.Message.CompletedAttachComboboxPreventBlur(),
)

const openedProjectPicker = Mount.resolveAll(
  [
    Combobox.PortalComboboxBackdrop,
    Combobox.Message.CompletedPortalComboboxBackdrop(),
  ],
  [Combobox.AnchorCombobox, Combobox.Message.CompletedAnchorCombobox()],
)

const unmountedProjectPicker = Mount.expectEnded(
  Combobox.AttachComboboxPreventBlur,
)

describe('board page', () => {
  test('shows the Columns in Position order', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, {
            board: roadmap,
            boardColumns: [done, toDo, inProgress],
          }),
        ),
      ),
      expect(role('heading', { name: 'Roadmap', level: 1 })).toExist(),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do.*In progress.*Done/,
      ),
    )
  })

  test('shows an estimate as a badge, and nothing without one', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, {
            board: roadmap,
            boardColumns: [
              { ...toDo, tasks: [{ ...writeSpec, estimate: 1 }, buildSidebar] },
            ],
          }),
        ),
      ),
      expect(role('img', { name: 'Estimate: 1 point' })).toHaveText('1'),
      expectAll(all.role('img', { name: /Estimate/ })).toHaveCount(1),
    )
  })

  test('shows each Column as a list of draggable Tasks', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(label('2 Tasks')).toHaveText('2'),
      inside(
        role('listbox', { name: 'To do' }),
        expectAll(all.role('option')).toHaveCount(2),
      ),
      expect(role('option', { name: /Write the spec/ })).toHaveAttr(
        'aria-roledescription',
        'draggable',
      ),
      expect(text('Agree on scope before building')).toExist(),
      expect(text('LNCH-1')).toExist(),
      expect(role('listbox', { name: 'In progress' })).toExist(),
      expect(label('0 Tasks')).toExist(),
      expect(text('No Tasks')).toExist(),
    )
  })

  test('opens a Task that is clicked', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      click(role('option', { name: /Write the spec/ })),
      Command.expectExact(
        NavigateToBoardTask({
          boardId: roadmap.id,
          reference: 'LNCH-1',
          layout: 'Columns',
        }),
      ),
      Command.resolve(
        NavigateToBoardTask,
        Message.CompletedNavigateToBoardTask(),
      ),
    )
  })

  test('opens a Task with Enter and picks it up with Space', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      keydown(role('option', { name: /Write the spec/ }), 'Enter'),
      Command.expectExact(NavigateToBoardTask),
      Command.resolve(
        NavigateToBoardTask,
        Message.CompletedNavigateToBoardTask(),
      ),
      keydown(role('option', { name: /Write the spec/ }), ' '),
      expectHandled(),
      Command.expectNone(),
    )
  })

  test('explains the keyboard controls on request', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(role('table')).not.toExist(),
      click(role('button', { name: 'Keyboard controls' })),
      Mount.resolve(
        Popover.AnchorPopover,
        Popover.Message.CompletedAnchorPopover(),
      ),
      Mount.resolve(
        Popover.PortalPopoverBackdrop,
        Popover.Message.CompletedPortalPopoverBackdrop(),
      ),
      expect(
        role('table', { name: 'Moving Tasks with the keyboard' }),
      ).toExist(),
      inside(
        role('table', { name: 'Board shortcuts' }),
        expect(role('row', { name: /New Task/ })).toContainText('n'),
        expect(
          role('row', { name: /Show or hide these controls/ }),
        ).toContainText('?'),
      ),
      expect(role('row', { name: /Open a Task/ })).toContainText('Enter'),
      expect(role('row', { name: /Pick up a Task/ })).toContainText('Space'),
      expect(role('row', { name: /Space or Enter/ })).toContainText('Drop it'),
      expect(role('row', { name: /← or →/ })).toContainText(
        'Move it to the previous or next Column',
      ),
    )
  })

  test('says so when a Move was rejected, until dismissed', () => {
    scene(
      { update, view },
      given(
        modifyFields(loadedRoadmap, {
          maybeFailedMove: () =>
            Option.some(
              FailedMove.Rejected({
                taskTitle: 'Write the spec',
                columnName: 'To do',
              }),
            ),
        }),
      ),
      expect(role('alert')).toContainText(
        '"Write the spec" could not be moved, so it is back in To do.',
      ),
      click(role('button', { name: 'Dismiss' })),
      expect(role('alert')).not.toExist(),
    )
  })

  test('says the Board was loaded again when it changed during a Move', () => {
    scene(
      { update, view },
      given(
        modifyFields(loadedRoadmap, {
          maybeFailedMove: () =>
            Option.some(
              FailedMove.BoardChanged({ taskTitle: 'Write the spec' }),
            ),
        }),
      ),
      expect(role('alert')).toContainText(
        'The Board changed while you moved "Write the spec", so it has been loaded again. Try the move again.',
      ),
    )
  })

  test('links back to all Boards', () => {
    scene(
      { update, view },
      given(withBoardDetail(RemoteData.loading(roadmap.id))),
      expect(text('Loading Board…')).not.toExist(),
      expect(role('link', { name: '← All Boards' })).toHaveAttr(
        'href',
        '/boards',
      ),
    )
  })

  test('points to Config when the Board has no Columns', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [] }),
        ),
      ),
      expect(text(/This Board has no Columns yet\./)).toExist(),
      expect(role('link', { name: 'Add Columns in Config' })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}/config`,
      ),
    )
  })

  test('links to the Board config from its header', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(role('link', { name: /Config/ })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}/config`,
      ),
    )
  })

  test('says so when the Board does not exist', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(RemoteData.failed(roadmap.id, ApiError.NotFound())),
      ),
      expect(text('This Board does not exist.')).toExist(),
      expect(role('button', { name: 'Try again' })).not.toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(RemoteData.failed(roadmap.id, ApiError.NetworkError())),
      ),
      click(role('button', { name: 'Try again' })),
      expect(text('Loading Board…')).not.toExist(),
      Command.resolve(
        WaitBeforeBoardLoadingNotice,
        BoardDetail.Message.CompletedWaitBeforeBoardLoadingNotice({
          boardId: roadmap.id,
        }),
      ),
      expect(text('Loading Board…')).toExist(),
      Command.resolve(
        FetchBoard,
        BoardDetail.Message.SucceededFetchBoard({
          board: roadmap,
          boardColumns: [toDo],
        }),
      ),
      expect(role('heading', { name: 'To do' })).toExist(),
      Command.resolve(
        FetchUsers,
        Message.SucceededFetchUsers({ users: [ada, grace] }),
      ),
    )
  })
})

describe('the Assignee on a card', () => {
  const roadmapWithAssignee = modifyFields(
    withBoardDetail(
      RemoteData.loaded(roadmap.id, {
        board: roadmap,
        boardColumns: [{ ...toDo, tasks: [assignedWriteSpec, buildSidebar] }],
      }),
    ),
    {
      users: () =>
        RemoteData.unkeyed<ReadonlyArray<User>>(
          AsyncData.Success({ data: [ada, grace] }),
        ),
    },
  )

  const assignees = all.role('img', { name: /Assignee/ })

  test('shows its name, and nothing for a Task without one', () => {
    scene(
      { update, view },
      given(roadmapWithAssignee),
      inside(
        role('option', { name: /Write the spec/ }),
        expect(role('img', { name: 'Assignee: Grace' })).toHaveText('Grace'),
      ),
      expectAll(assignees).toHaveCount(1),
    )
  })

  test('follows a change of Assignee', () => {
    scene(
      { update, view },
      given(
        showSavedTask(roadmapWithAssignee, {
          ...assignedWriteSpec,
          column_id: toDo.column.id,
          assigned_to: ada.id,
        }),
      ),
      expect(role('img', { name: 'Assignee: Ada' })).toExist(),
      expectAll(assignees).toHaveCount(1),
    )
  })

  test('goes away when the Assignee is cleared', () => {
    scene(
      { update, view },
      given(
        showSavedTask(roadmapWithAssignee, {
          ...assignedWriteSpec,
          column_id: toDo.column.id,
          assigned_to: null,
        }),
      ),
      expect(role('option', { name: /Write the spec/ })).toExist(),
      expectAll(assignees).toHaveCount(0),
    )
  })

  test('is on the copy that follows the pointer', () => {
    scene(
      { update, view },
      given(
        modifyFields(roadmapWithAssignee, {
          taskDrag: () => draggingWriteSpec,
        }),
      ),
      expect(text('Grace')).toExist(),
    )
  })

  test('is left out when the Users cannot be loaded', () => {
    const roadmapLoad = load(
      modifyFields(roadmapWithAssignee, { users: () => init().users }),
      roadmap.id,
    )
    scene(
      { update, view },
      given(
        update(
          roadmapLoad.model,
          Message.FailedFetchUsers({ error: ApiError.ServerError() }),
        ).model,
      ),
      expect(role('option', { name: /Write the spec/ })).toExist(),
      expectAll(assignees).toHaveCount(0),
      expect(role('alert')).not.toExist(),
    )
  })
})

describe('a Board as a list', () => {
  const list = { update, view: viewIn({ layout: 'List' }) }

  const withUsers = (model: Model): Model =>
    modifyFields(model, {
      users: () =>
        RemoteData.unkeyed<ReadonlyArray<User>>(
          AsyncData.Success({ data: [ada, grace] }),
        ),
    })

  const writeSpecRow = role('option', { name: /Write the spec/ })
  const toDoRows = role('listbox', { name: 'To do' })
  const inProgressRows = role('listbox', { name: 'In progress' })

  const dragged = (message: TaskDrag.Message) =>
    Subscription.emit(Message.GotTaskDragMessage({ message }))

  const pointerOver = (columnId: string, index: number) =>
    dragged(
      TaskDrag.Message.MovedPointer({
        screenX: 100,
        screenY: 300,
        clientX: 100,
        clientY: 300,
        maybeDropTarget: Option.some({ containerId: columnId, index }),
      }),
    )

  const draggingWriteSpecOnRoadmap = modifyFields(loadedRoadmap, {
    taskDrag: () => draggingWriteSpec,
  })

  const savedMove = Command.resolve(
    MoveTask,
    Message.SucceededMoveTask({ task: writeSpec }),
  )

  test('the switch links to both layouts and marks the shown one', () => {
    const switchLink = (name: string) => role('link', { name })
    scene(
      { update, view },
      given(loadedRoadmap),
      inside(
        role('navigation', { name: 'Board layout' }),
        expect(switchLink('Board')).toHaveAttr('aria-current', 'true'),
        expect(switchLink('List')).not.toHaveAttr('aria-current'),
        expect(switchLink('List')).toHaveAttr(
          'href',
          `/boards/${roadmap.id}?view=list`,
        ),
      ),
    )
    scene(
      list,
      given(loadedRoadmap),
      inside(
        role('navigation', { name: 'Board layout' }),
        expect(switchLink('List')).toHaveAttr('aria-current', 'true'),
        expect(switchLink('Board')).not.toHaveAttr('aria-current'),
        expect(switchLink('Board')).toHaveAttr('href', `/boards/${roadmap.id}`),
      ),
    )
  })

  test('shows every Column in Position order, with its Tasks as rows', () => {
    scene(
      list,
      given(
        withUsers(
          withBoardDetail(
            RemoteData.loaded(roadmap.id, {
              board: roadmap,
              boardColumns: [
                inProgress,
                {
                  ...toDo,
                  tasks: [{ ...assignedWriteSpec, estimate: 3 }, buildSidebar],
                },
              ],
            }),
          ),
        ),
      ),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do.*Write the spec.*Build the sidebar.*In progress.*No Tasks/,
      ),
      expect(label('2 Tasks')).toHaveText('2'),
      expect(label('0 Tasks')).toHaveText('0'),
      inside(
        writeSpecRow,
        expect(text('LNCH-1')).toExist(),
        expect(role('img', { name: 'Assignee: Grace' })).toHaveText('Grace'),
        expect(role('img', { name: 'Estimate: 3 points' })).toHaveText('3'),
      ),
      expect(role('option', { name: /Build the sidebar/ })).toHaveText(
        'LNCH-2Build the sidebar',
      ),
    )
  })

  test('shows the Tasks without names when the Users cannot be loaded', () => {
    scene(
      list,
      given(
        update(
          load(
            withBoardDetail(
              RemoteData.loaded(roadmap.id, {
                board: roadmap,
                boardColumns: [{ ...toDo, tasks: [assignedWriteSpec] }],
              }),
            ),
            roadmap.id,
          ).model,
          Message.FailedFetchUsers({ error: ApiError.ServerError() }),
        ).model,
      ),
      expect(writeSpecRow).toExist(),
      expect(role('img', { name: /Assignee/ })).not.toExist(),
      expect(role('alert')).not.toExist(),
    )
  })

  test('names the parts of the rows in each Column that has Tasks', () => {
    const headings = all.text(/^(Assignee|Estimate)$/)
    scene(list, given(loadedRoadmap), expectAll(headings).toHaveCount(2))
    scene(
      list,
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, {
            board: roadmap,
            boardColumns: [toDo, { ...inProgress, tasks: [assignedWriteSpec] }],
          }),
        ),
      ),
      expectAll(headings).toHaveCount(4),
    )
    scene(
      { update, view },
      given(loadedRoadmap),
      expectAll(headings).toHaveCount(0),
    )
  })

  test('opens a Task over the list', () => {
    scene(
      list,
      given(loadedRoadmap),
      click(writeSpecRow),
      Command.expectExact(
        NavigateToBoardTask({
          boardId: roadmap.id,
          reference: 'LNCH-1',
          layout: 'List',
        }),
      ),
      Command.resolve(
        NavigateToBoardTask,
        Message.CompletedNavigateToBoardTask(),
      ),
    )
  })

  test('describes the keys as moving between Columns above and below', () => {
    scene(
      list,
      given(loadedRoadmap),
      click(role('button', { name: 'Keyboard controls' })),
      Mount.resolve(
        Popover.AnchorPopover,
        Popover.Message.CompletedAnchorPopover(),
      ),
      Mount.resolve(
        Popover.PortalPopoverBackdrop,
        Popover.Message.CompletedPortalPopoverBackdrop(),
      ),
      expect(role('row', { name: /← or →/ })).toContainText(
        'Move it to the Column above or below',
      ),
      expect(role('row', { name: /Tab or Shift\+Tab/ })).toContainText(
        'Move it to the Column below or above',
      ),
    )
  })

  test('points to Config when the Board has no Columns', () => {
    scene(
      list,
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [] }),
        ),
      ),
      expect(text(/This Board has no Columns yet\./)).toExist(),
      expect(role('link', { name: 'Add Columns in Config' })).toExist(),
    )
  })

  test('a Task dropped lower in its Column changes its Position', () => {
    scene(
      list,
      given(draggingWriteSpecOnRoadmap),
      pointerOver(toDo.column.id, 1),
      dragged(TaskDrag.Message.ReleasedPointer()),
      Command.expectExact(
        MoveTask({
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: toDo.column.id,
          maybeBeforeTaskId: Option.none(),
        }),
      ),
      savedMove,
      expect(toDoRows).toHaveText(/Build the sidebar.*Write the spec/),
    )
  })

  test('a Task dropped on a Column with no Tasks moves there', () => {
    scene(
      list,
      given(draggingWriteSpecOnRoadmap),
      expect(text('No Tasks')).toExist(),
      pointerOver(inProgress.column.id, 0),
      expect(text('No Tasks')).not.toExist(),
      dragged(TaskDrag.Message.ReleasedPointer()),
      Command.expectExact(
        MoveTask({
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: inProgress.column.id,
          maybeBeforeTaskId: Option.none(),
        }),
      ),
      savedMove,
      inside(inProgressRows, expect(writeSpecRow).toExist()),
      expectAll(all.label('1 Task')).toHaveCount(2),
    )
  })

  test('the keyboard carries a Task to the Column below', () => {
    scene(
      list,
      given(loadedRoadmap),
      keydown(writeSpecRow, ' '),
      dragged(TaskDrag.Message.PressedArrowKey({ direction: 'Right' })),
      Command.resolve(
        DragAndDrop.ResolveKeyboardMove,
        TaskDrag.Message.CompletedResolveKeyboardMove({
          targetContainerId: inProgress.column.id,
          targetIndex: 0,
        }),
      ),
      Command.resolve(
        DragAndDrop.FocusItem,
        TaskDrag.Message.CompletedFocusItem(),
      ),
      inside(inProgressRows, expect(writeSpecRow).toExist()),
      dragged(TaskDrag.Message.ConfirmedKeyboardDrop()),
      Command.resolve(
        DragAndDrop.FocusItem,
        TaskDrag.Message.CompletedFocusItem(),
      ),
      savedMove,
      inside(inProgressRows, expect(writeSpecRow).toExist()),
    )
  })

  test('a Move that cannot be saved puts the Task back and says so', () => {
    scene(
      list,
      given(draggingWriteSpecOnRoadmap),
      pointerOver(inProgress.column.id, 0),
      dragged(TaskDrag.Message.ReleasedPointer()),
      Command.resolve(
        MoveTask,
        Message.FailedMoveTask({
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          error: ApiError.ServerError(),
        }),
      ),
      Command.resolve(
        DragAndDrop.FocusItem,
        TaskDrag.Message.CompletedFocusItem(),
      ),
      expect(role('alert')).toContainText(
        '"Write the spec" could not be moved, so it is back in To do.',
      ),
      expect(toDoRows).toHaveText(/Write the spec.*Build the sidebar/),
    )
  })
})

describe.each(['Columns', 'List'] as const)(
  'dragging a Task with a pointer in the %s layout',
  layout => {
    const board = { update, view: viewIn({ layout }) }
    const writeSpecTask = role('option', { name: /Write the spec/ })
    const dragHandle = selector('[data-task-drag-handle]')

    const draggedToInProgress = [
      TaskDrag.Message.MovedPointer({
        screenX: 100,
        screenY: 300,
        clientX: 100,
        clientY: 300,
        maybeDropTarget: Option.some({
          containerId: inProgress.column.id,
          index: 0,
        }),
      }),
      TaskDrag.Message.ReleasedPointer(),
    ].map(message => Subscription.emit(Message.GotTaskDragMessage({ message })))

    const movedToInProgress = [
      Command.expectExact(
        MoveTask({
          taskId: writeSpec.id,
          fromColumnId: toDo.column.id,
          fromIndex: 0,
          toColumnId: inProgress.column.id,
          maybeBeforeTaskId: Option.none(),
        }),
      ),
      Command.resolve(MoveTask, Message.SucceededMoveTask({ task: writeSpec })),
    ] as const

    test('a touch on the drag handle picks the Task up', () => {
      scene(
        board,
        given(loadedRoadmap),
        inside(
          writeSpecTask,
          pointerDown(dragHandle, { pointerType: 'touch' }),
        ),
        ...draggedToInProgress,
        ...movedToInProgress,
      )
    })

    test('a touch outside the drag handle leaves the Task to scroll', () => {
      scene(
        board,
        given(loadedRoadmap),
        pointerDown(text('Write the spec'), { pointerType: 'touch' }),
        expectIgnored(),
        expect(writeSpecTask).not.toHaveStyle('touch-action', 'none'),
      )
    })

    test('a mouse picks the Task up from anywhere on it', () => {
      scene(
        board,
        given(loadedRoadmap),
        pointerDown(text('Write the spec'), { pointerType: 'mouse' }),
        ...draggedToInProgress,
        ...movedToInProgress,
      )
    })

    test('a tap on the drag handle does not open the Task', () => {
      scene(
        board,
        given(loadedRoadmap),
        inside(writeSpecTask, click(dragHandle)),
        Command.expectNone(),
      )
    })

    test('the drag handle is hidden from the keyboard and screen readers', () => {
      scene(
        board,
        given(loadedRoadmap),
        inside(
          writeSpecTask,
          expect(dragHandle).toHaveAttr('aria-hidden', 'true'),
          expect(dragHandle).not.toHaveAttr('tabindex'),
        ),
      )
    })
  },
)

const clickedNewTask = [
  click(role('button', { name: 'New Task' })),
  Command.resolve(
    FocusNewTaskButton,
    NewTask.Message.CompletedFocusNewTaskButton({ columnId: toDo.column.id }),
  ),
] as const

/**
 * The drawer opens, slides in, and its Mount takes hold of the page. Both the
 * open and the Mount ask to wait for a paint before the slide starts.
 */
const openedDrawer = [
  Mount.resolve(
    Dialog.AcquireResources,
    Dialog.Message.SucceededAcquireResources(),
  ),
  Command.resolveAll(
    [Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()],
    [
      Animation.WaitForPaint,
      Animation.Message.CompletedWaitForPaint({ generation: 1 }),
    ],
    [
      Animation.WaitForPaint,
      Animation.Message.CompletedWaitForPaint({ generation: 1 }),
    ],
    [
      Animation.WaitForAnimationSettled,
      Animation.Message.EndedAnimation({ generation: 1 }),
    ],
  ),
] as const

// NOTE: with foldkit 0.170.0, once one scene in a file has ended the drawer's
// `AcquireResources` Mount, the next scene that ends it reports one more ended
// Mount than it rendered. So only this file's first scene closes the drawer;
// the other ways of closing it are tested in `newTask/scene.test.ts`.
const closedDrawer = [
  Command.resolve(
    Animation.WaitForPaint,
    Animation.Message.CompletedWaitForPaint({ generation: 2 }),
  ),
  Command.resolve(
    Animation.WaitForAnimationSettled,
    Animation.Message.EndedAnimation({ generation: 2 }),
  ),
  Mount.expectEnded(Dialog.AcquireResources),
  Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
] as const

const newTaskDrawer = role('dialog', { name: 'New Task' })

describe('new Task drawer', () => {
  test('one New Task button in the header replaces the Column buttons', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      expect(role('button', { name: 'New Task' })).toHaveAttr(
        'aria-keyshortcuts',
        'n',
      ),
      expect(role('button', { name: /Add Task/ })).not.toExist(),
      expect(newTaskDrawer).not.toExist(),
    )
  })

  test('adds a Task to the bottom of the picked Column', () => {
    const shipIt = Task.make({
      id: 'ship-it',
      reference: 'LNCH-3',
      reference_number: 3,
      project_id: launch.id,
      title: 'Ship it',
      description: 'Release to everyone',
      column_id: inProgress.column.id,
      estimate: 0.5,
      created_at: '2026-12-07T10:00:00Z',
      updated_at: '2026-12-07T10:00:00Z',
    })

    scene(
      { update, view },
      given(loadedRoadmap),
      ...clickedNewTask,
      ...openedDrawer,
      fetchedProjects([launch]),
      mountedProjectPicker,
      inside(
        newTaskDrawer,
        expect(label('Column')).toHaveValue(toDo.column.id),
        type(label('Title'), 'Ship it'),
        type(label('Description (optional)'), 'Release to everyone'),
        expect(label('Estimate (optional)')).toHaveValue(''),
        type(label('Estimate (optional)'), '-1'),
        expect(label('Estimate (optional)')).toHaveAttr('aria-invalid', 'true'),
        type(label('Estimate (optional)'), '0.5'),
        expect(label('Estimate (optional)')).not.toHaveAttr('aria-invalid'),
        type(label('Project'), 'lau'),
      ),
      openedProjectPicker,
      click(role('option', { name: 'Launch' })),
      Command.resolve(
        Combobox.FocusInput,
        Combobox.Message.CompletedFocusInput(),
      ),
      Mount.expectEnded(
        Combobox.PortalComboboxBackdrop,
        Combobox.AnchorCombobox,
      ),
      expect(label('Project')).toHaveValue('Launch'),
      change(label('Column'), inProgress.column.id),
      submit(role('form')),
      Command.expectExact(
        CreateTask({
          columnId: inProgress.column.id,
          title: 'Ship it',
          description: 'Release to everyone',
          projectId: launch.id,
          estimate: 0.5,
        }),
      ),
      Command.resolve(
        CreateTask,
        NewTask.Message.SucceededCreateTask({
          columnId: inProgress.column.id,
          task: shipIt,
        }),
      ),
      ...closedDrawer,
      unmountedProjectPicker,
      expect(newTaskDrawer).not.toExist(),
      inside(
        role('listbox', { name: 'In progress' }),
        expect(role('option', { name: /Ship it/ })).toExist(),
        expect(role('img', { name: 'Estimate: 0.5 points' })).toExist(),
      ),
      expect(label('1 Task')).toExist(),
    )
  })

  test('starts on the Default Column, and the User can pick another', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, {
            board: modifyFields(roadmap, {
              default_column_id: () => inProgress.column.id,
            }),
            boardColumns: [toDo, inProgress],
          }),
        ),
      ),
      click(role('button', { name: 'New Task' })),
      Command.expectExact(
        FocusNewTaskButton({ columnId: inProgress.column.id }),
      ),
      Command.resolve(
        FocusNewTaskButton,
        NewTask.Message.CompletedFocusNewTaskButton({
          columnId: inProgress.column.id,
        }),
      ),
      ...openedDrawer,
      fetchedProjects([launch]),
      mountedProjectPicker,
      expect(label('Column')).toHaveValue(inProgress.column.id),
      change(label('Column'), toDo.column.id),
      expect(label('Column')).toHaveValue(toDo.column.id),
    )
  })

  test('a Task needs a title and a Project before it can be added', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      ...clickedNewTask,
      ...openedDrawer,
      fetchedProjects([launch]),
      mountedProjectPicker,
      expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      type(label('Title'), 'Ship it'),
      expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      focus(label('Project')),
      openedProjectPicker,
      click(role('option', { name: 'Launch' })),
      Command.resolve(
        Combobox.FocusInput,
        Combobox.Message.CompletedFocusInput(),
      ),
      Mount.expectEnded(
        Combobox.PortalComboboxBackdrop,
        Combobox.AnchorCombobox,
      ),
      expect(role('button', { name: 'Add Task' })).toBeEnabled(),
    )
  })

  test('says why a Task could not be added and keeps what was typed', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      ...clickedNewTask,
      ...openedDrawer,
      fetchedProjects([launch]),
      mountedProjectPicker,
      type(label('Title'), 'Ship it'),
      focus(label('Project')),
      openedProjectPicker,
      click(role('option', { name: 'Launch' })),
      Command.resolve(
        Combobox.FocusInput,
        Combobox.Message.CompletedFocusInput(),
      ),
      Mount.expectEnded(
        Combobox.PortalComboboxBackdrop,
        Combobox.AnchorCombobox,
      ),
      submit(role('form')),
      Command.resolve(
        CreateTask,
        NewTask.Message.FailedCreateTask({ error: ApiError.NotFound() }),
      ),
      inside(
        newTaskDrawer,
        expect(role('alert')).toHaveText('This Column no longer exists.'),
      ),
      expect(label('Title')).toHaveValue('Ship it'),
      expect(label('Project')).toHaveValue('Launch'),
    )
  })

  test('clicking into the Project field lists every Project', () => {
    const beta = { ...launch, id: 'beta-project', name: 'Beta' }
    scene(
      { update, view },
      given(loadedRoadmap),
      ...clickedNewTask,
      ...openedDrawer,
      fetchedProjects([launch, beta]),
      mountedProjectPicker,
      expect(role('option', { name: 'Launch' })).not.toExist(),
      focus(label('Project')),
      openedProjectPicker,
      expect(role('option', { name: 'Launch' })).toExist(),
      expect(role('option', { name: 'Beta' })).toExist(),
    )
  })

  test('a Task cannot be added until there is a Project', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      ...clickedNewTask,
      ...openedDrawer,
      fetchedProjects([]),
      inside(
        newTaskDrawer,
        expect(text(/Every Task needs a Project/)).toExist(),
        expect(role('link', { name: 'Create a Project' })).toHaveAttr(
          'href',
          '/projects',
        ),
        type(label('Title'), 'Ship it'),
        expect(role('button', { name: 'Add Task' })).toBeDisabled(),
      ),
      submit(role('form')),
      Command.expectNone(),
    )
  })

  test('Projects that could not be loaded can be loaded again', () => {
    scene(
      { update, view },
      given(loadedRoadmap),
      ...clickedNewTask,
      ...openedDrawer,
      expect(text('Loading Projects…')).toExist(),
      Command.resolve(
        FetchProjects,
        NewTask.Message.FailedFetchProjects({ error: ApiError.ServerError() }),
      ),
      inside(
        newTaskDrawer,
        expect(role('alert')).toContainText(
          'The Projects could not be loaded.',
        ),
        click(role('button', { name: 'Try again' })),
      ),
      fetchedProjects([launch]),
      mountedProjectPicker,
      expect(label('Project')).toExist(),
    )
  })

  test('the New Task button says why it is off when the Board has no Columns', () => {
    scene(
      { update, view },
      given(
        withBoardDetail(
          RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [] }),
        ),
      ),
      expect(role('button', { name: 'New Task' })).toHaveAttr(
        'aria-disabled',
        'true',
      ),
      expect(role('button', { name: 'New Task' })).toHaveAttr(
        'title',
        'Add a Column in Config before adding Tasks.',
      ),
    )
  })
})
