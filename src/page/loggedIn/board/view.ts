import { Array, Option, String } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Popover } from '@foldkit/ui'

import { type ApiError } from '../../../api/client'
import { type Board, type Task, type User } from '../../../api/generated'
import {
  type BoardColumn,
  byPosition,
  defaultColumn,
} from '../../../domain/board'
import { type BoardLayout } from '../../../domain/boardLayout'
import { estimateText } from '../../../domain/estimate'
import { findAssignee } from '../../../domain/task'
import { boardConfigRouter, boardRouter, boardsRouter } from '../../../route'
import { loadFailedView, loadingView } from '../../../ui/notice'
import * as RemoteData from '../../../ui/remoteData'
import { Message } from './message'
import { FailedMove, Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'
import styles from './view.module.css'

export type ViewInputs = Readonly<{ layout: BoardLayout }>

// TASK

/** The Users, or none until they load or when they can't be loaded. */
const loadedUsers = (model: Model): ReadonlyArray<User> =>
  Option.getOrElse(RemoteData.getData(model.users), () => [])

/** The estimate as a small badge, or nothing for a Task without one. */
const estimateBadgeView = (task: Task, h: HtmlBuilder<Message>): Html =>
  Option.match(Option.fromNullishOr(task.estimate), {
    onNone: () => h.empty,
    onSome: estimate =>
      h.span(
        [
          h.Class(styles.estimate),
          h.Role('img'),
          h.AriaLabel(`Estimate: ${estimateText(estimate)}`),
          h.Title(`Estimate: ${estimateText(estimate)}`),
        ],
        [`${estimate}`],
      ),
  })

/** The Assignee's name, or nothing for a Task whose Assignee isn't known. */
const assigneeView = (
  task: Task,
  users: ReadonlyArray<User>,
  h: HtmlBuilder<Message>,
): Html =>
  Option.match(findAssignee(users, task), {
    onNone: () => h.empty,
    onSome: ({ name }) =>
      h.div(
        [
          h.Class(styles.assignee),
          h.Role('img'),
          h.AriaLabel(`Assignee: ${name}`),
          h.Title(`Assignee: ${name}`),
        ],
        [name],
      ),
  })

type TaskContentView = (
  task: Task,
  users: ReadonlyArray<User>,
  h: HtmlBuilder<Message>,
) => ReadonlyArray<Html>

const cardContent: TaskContentView = (task, users, h) => [
  h.div(
    [h.Class(styles.taskHeader)],
    [
      h.span([h.Class(styles.taskReference)], [task.reference]),
      estimateBadgeView(task, h),
    ],
  ),
  h.h3([h.Class(styles.taskTitle)], [task.title]),
  String.isNonEmpty(task.description)
    ? h.p([h.Class(styles.taskDescription)], [task.description])
    : h.empty,
  assigneeView(task, users, h),
]

/** One line, or two on a phone. Each part keeps its place without the others. */
const rowContent: TaskContentView = (task, users, h) => [
  h.div(
    [h.Class(styles.rowContent)],
    [
      h.span([h.Class(styles.taskReference)], [task.reference]),
      h.span([h.Class(styles.rowTitle)], [task.title]),
      assigneeView(task, users, h),
      estimateBadgeView(task, h),
    ],
  ),
]

/**
 * Names the parts of a Column's rows that don't explain themselves, in line
 * with them. Hidden from screen readers, which hear the name in each row.
 */
const rowHeadingsView = (h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(styles.rowHeadings), h.AriaHidden(true)],
    [
      h.span([h.Class(styles.assigneeHeading)], ['Assignee']),
      h.span([h.Class(styles.estimateHeading)], ['Estimate']),
    ],
  )

// LAYOUT

/**
 * What sets the two layouts apart. Both draw the same Columns and Tasks, in
 * the same order, so dragging works the same way in either.
 */
type LayoutParts = Readonly<{
  taskContent: TaskContentView
  headingsView: (h: HtmlBuilder<Message>) => Html
  columns: string
  column: string
  dropTargetColumn: string
  columnHeader: string
  tasks: string
  noTasks: string
  task: string
  carriedTask: string
  ghostTask: string
  dropPlaceholder: string
  vacatedPlace: string
}>

const layoutParts: Readonly<Record<BoardLayout, LayoutParts>> = {
  Columns: {
    taskContent: cardContent,
    headingsView: h => h.empty,
    columns: styles.columns,
    column: styles.column,
    dropTargetColumn: styles.dropTargetColumn,
    columnHeader: styles.columnHeader,
    tasks: styles.tasks,
    noTasks: styles.noTasks,
    task: styles.task,
    carriedTask: styles.carriedTask,
    ghostTask: styles.ghostTask,
    dropPlaceholder: styles.dropPlaceholder,
    vacatedPlace: styles.task,
  },
  List: {
    taskContent: rowContent,
    headingsView: rowHeadingsView,
    columns: styles.listColumns,
    column: styles.listColumn,
    dropTargetColumn: styles.dropTargetListColumn,
    columnHeader: styles.listColumnHeader,
    tasks: styles.rows,
    noTasks: styles.noRows,
    task: styles.row,
    carriedTask: styles.carriedRow,
    ghostTask: styles.ghostRow,
    dropPlaceholder: styles.rowDropPlaceholder,
    vacatedPlace: styles.vacatedRow,
  },
}

const layoutChoices: ReadonlyArray<
  Readonly<{ layout: BoardLayout; label: string }>
> = [
  { layout: 'Columns', label: 'Board' },
  { layout: 'List', label: 'List' },
]

/** Links to the Board in each layout, so the choice is in the URL. */
const layoutSwitchView = (
  board: Board,
  shownLayout: BoardLayout,
  h: HtmlBuilder<Message>,
): Html =>
  h.nav(
    [h.Class(styles.layoutSwitch), h.AriaLabel('Board layout')],
    Array.map(layoutChoices, ({ layout, label }) =>
      h.keyed('a')(
        layout,
        [
          h.Href(boardRouter({ boardId: board.id, layout })),
          h.Class(styles.layoutLink),
          ...(layout === shownLayout ? [h.AriaCurrent('true')] : []),
        ],
        [label],
      ),
    ),
  )

// DRAGGABLE TASK

const toTaskDragMessage = (message: TaskDrag.Message): Message =>
  Message.GotTaskDragMessage({ message })

const taskView = (
  model: Model,
  layout: BoardLayout,
  columnId: string,
  task: Task,
  index: number,
  className: string,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('li')(
    task.id,
    [
      h.Class(className),
      ...TaskDrag.taskAttributes(
        {
          model: model.taskDrag,
          task,
          columnId,
          index,
          toParentMessage: toTaskDragMessage,
          openMessage: Message.SelectedTask({
            reference: task.reference,
            layout,
          }),
        },
        h,
      ),
    ],
    [
      ...layoutParts[layout].taskContent(task, loadedUsers(model), h),
      h.span([
        h.Class(styles.dragHandle),
        ...TaskDrag.dragHandleAttributes(toTaskDragMessage, h),
      ]),
    ],
  )

const taskSlotView = (
  model: Model,
  layout: BoardLayout,
  columnId: string,
  slot: TaskDrag.TaskSlot,
  h: HtmlBuilder<Message>,
): Html => {
  const parts = layoutParts[layout]
  return TaskDrag.TaskSlot.match(slot, {
    Resting: ({ task, index }) =>
      taskView(model, layout, columnId, task, index, parts.task, h),
    Carried: ({ task, index }) =>
      taskView(model, layout, columnId, task, index, parts.carriedTask, h),
    DropPlaceholder: () =>
      h.keyed('li')('drop-placeholder', [
        h.Class(parts.dropPlaceholder),
        h.AriaHidden(true),
      ]),
    Vacated: ({ task }) =>
      h.keyed('li')(
        'vacated-place',
        [h.Class(parts.vacatedPlace), h.AriaHidden(true)],
        parts.taskContent(task, loadedUsers(model), h),
      ),
  })
}

// COLUMN

const taskCountLabel = (tasks: ReadonlyArray<Task>): string =>
  tasks.length === 1 ? '1 Task' : `${tasks.length} Tasks`

const columnView = (
  model: Model,
  layout: BoardLayout,
  boardColumns: ReadonlyArray<BoardColumn>,
  boardColumn: BoardColumn,
  h: HtmlBuilder<Message>,
): Html => {
  const { taskDrag } = model
  const { column, tasks } = boardColumn
  const parts = layoutParts[layout]
  const slots = TaskDrag.taskSlots(taskDrag, layout, boardColumns, boardColumn)

  return h.keyed('li')(
    column.id,
    [
      h.Class(
        TaskDrag.isDropTarget(taskDrag, column.id)
          ? parts.dropTargetColumn
          : parts.column,
      ),
    ],
    [
      h.header(
        [h.Class(parts.columnHeader)],
        [
          h.h2([h.Class(styles.columnName)], [column.name]),
          h.span(
            [h.Class(styles.taskCount), h.AriaLabel(taskCountLabel(tasks))],
            [`${tasks.length}`],
          ),
          Array.isReadonlyArrayEmpty(tasks) ? h.empty : parts.headingsView(h),
        ],
      ),
      h.ul(
        [
          h.Class(parts.tasks),
          ...TaskDrag.columnAttributes(column.id, column.name),
        ],
        Array.map(slots, slot =>
          taskSlotView(model, layout, column.id, slot, h),
        ),
      ),
      Array.isReadonlyArrayEmpty(slots)
        ? h.p([h.Class(parts.noTasks)], ['No Tasks'])
        : h.empty,
    ],
  )
}

const noColumnsView = (board: Board, h: HtmlBuilder<Message>): Html =>
  h.p(
    [h.Class(styles.noColumns)],
    [
      'This Board has no Columns yet. ',
      h.a(
        [
          h.Href(boardConfigRouter({ boardId: board.id })),
          h.Class(styles.link),
        ],
        ['Add Columns in Config'],
      ),
      '.',
    ],
  )

const columnsView = (
  model: Model,
  layout: BoardLayout,
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(Array.sort(boardColumns, byPosition), {
    onEmpty: () => noColumnsView(board, h),
    onNonEmpty: sortedBoardColumns =>
      h.ol(
        [
          h.Class(layoutParts[layout].columns),
          h.AriaLabel('Columns'),
          ...TaskDrag.columnsAttributes(h),
        ],
        Array.map(sortedBoardColumns, boardColumn =>
          columnView(model, layout, boardColumns, boardColumn, h),
        ),
      ),
  })

// KEYBOARD CONTROLS

const KEYBOARD_CONTROLS_ANCHOR: Popover.AnchorConfig = {
  placement: 'bottom-end',
  gap: 6,
  padding: 8,
}

const KEYBOARD_CONTROLS_SHORTCUT = '?'

const keysView = (
  keys: ReadonlyArray<string>,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> =>
  Array.intersperse(
    Array.map(keys, key => h.kbd([h.Class(styles.key)], [key])),
    h.span([h.Class(styles.keySeparator)], [' or ']),
  )

const boardShortcuts: ReadonlyArray<TaskDrag.KeyboardControl> = [
  { keys: [NewTask.NEW_TASK_SHORTCUT], action: 'New Task' },
  {
    keys: [KEYBOARD_CONTROLS_SHORTCUT],
    action: 'Show or hide these controls',
  },
]

const controlsTable = (
  caption: string,
  controls: ReadonlyArray<TaskDrag.KeyboardControl>,
  h: HtmlBuilder<Message>,
): Html =>
  h.table(
    [h.Class(styles.controlsTable)],
    [
      h.caption([h.Class(styles.controlsCaption)], [caption]),
      h.thead(
        [],
        [
          h.tr(
            [],
            [
              h.th([h.Scope('col')], ['Keys']),
              h.th([h.Scope('col')], ['What they do']),
            ],
          ),
        ],
      ),
      h.tbody(
        [],
        Array.map(controls, ({ keys, action }) =>
          h.keyed('tr')(
            action,
            [],
            [
              h.td([h.Class(styles.keysCell)], keysView(keys, h)),
              h.td([], [action]),
            ],
          ),
        ),
      ),
    ],
  )

const keyboardControlsView = (
  keyboardControls: Popover.Model,
  layout: BoardLayout,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: 'keyboard-controls',
    model: keyboardControls,
    view: Popover.view,
    viewInputs: {
      anchor: KEYBOARD_CONTROLS_ANCHOR,
      ariaLabel: 'Keyboard controls',
      toView: ({ button, panel, backdrop, isVisible }: Popover.RenderInfo) =>
        h.div(
          [h.Class(styles.keyboardControls)],
          [
            h.button(
              [
                ...button,
                h.Class(styles.keyboardControlsButton),
                h.AriaKeyshortcuts(KEYBOARD_CONTROLS_SHORTCUT),
              ],
              [
                '⌨ Keyboard controls',
                h.kbd(
                  [h.Class(styles.shortcutHint), h.AriaHidden(true)],
                  [KEYBOARD_CONTROLS_SHORTCUT],
                ),
              ],
            ),
            ...(isVisible
              ? [
                  h.div([...backdrop, h.Class(styles.popoverBackdrop)]),
                  h.div(
                    [...panel, h.Class(styles.keyboardControlsPanel)],
                    [
                      controlsTable('Board shortcuts', boardShortcuts, h),
                      controlsTable(
                        'Moving Tasks with the keyboard',
                        TaskDrag.keyboardControls(layout),
                        h,
                      ),
                    ],
                  ),
                ]
              : []),
          ],
        ),
    },
    toParentMessage: message => Message.GotKeyboardControlsMessage({ message }),
  })

// BOARD

const newTaskView = (
  newTask: NewTask.Model,
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: 'new-task',
    model: newTask,
    view: NewTask.view,
    viewInputs: {
      columns: Array.map(
        Array.sort(boardColumns, byPosition),
        ({ column }) => column,
      ),
      maybeDefaultColumn: Option.map(
        defaultColumn(board, boardColumns),
        ({ column }) => column,
      ),
    },
    toParentMessage: message => Message.GotNewTaskMessage({ message }),
  })

const failedMoveView = (
  failedMove: FailedMove,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(styles.failedMove), h.Role('alert')],
    [
      h.p(
        [h.Class(styles.failedMoveText)],
        [
          FailedMove.match(failedMove, {
            Rejected: ({ taskTitle, columnName }) =>
              `"${taskTitle}" could not be moved, so it is back in ${columnName}.`,
            BoardChanged: ({ taskTitle }) =>
              `The Board changed while you moved "${taskTitle}", so it has been loaded again. Try the move again.`,
          }),
        ],
      ),
      Button.view(
        {
          onClick: Message.ClickedDismissFailedMove(),
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(styles.dismiss)],
              ['Dismiss'],
            ),
        },
        h,
      ),
    ],
  )

const loadedView = (
  model: Model,
  layout: BoardLayout,
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [],
    [
      h.header(
        [h.Class(styles.header)],
        [
          h.div(
            [],
            [
              h.h1([h.Class(styles.title)], [board.name]),
              String.isNonEmpty(board.description)
                ? h.p([h.Class(styles.description)], [board.description])
                : h.empty,
            ],
          ),
          h.div(
            [h.Class(styles.headerActions)],
            [
              layoutSwitchView(board, layout, h),
              keyboardControlsView(model.keyboardControls, layout, h),
              h.a(
                [
                  h.Href(boardConfigRouter({ boardId: board.id })),
                  h.Class(styles.configLink),
                ],
                ['⚙ Config'],
              ),
              newTaskView(model.newTask, board, boardColumns, h),
            ],
          ),
        ],
      ),
      Option.match(model.maybeFailedMove, {
        onNone: () => h.empty,
        onSome: failedMove => failedMoveView(failedMove, h),
      }),
      columnsView(model, layout, board, boardColumns, h),
      TaskDrag.ghostView(
        model.taskDrag,
        boardColumns,
        task =>
          h.div(
            [h.Class(layoutParts[layout].ghostTask)],
            layoutParts[layout].taskContent(task, loadedUsers(model), h),
          ),
        h,
      ),
    ],
  )

const boardFailedView = (error: ApiError, h: HtmlBuilder<Message>): Html =>
  loadFailedView(
    error,
    {
      notFoundText: 'This Board does not exist.',
      failedText: 'The Board could not be loaded.',
      onRetry: Message.ClickedRetryFetchBoard(),
    },
    h,
  )

export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, { layout }, h) =>
    h.section(
      [],
      [
        h.a(
          [h.Href(boardsRouter()), h.Class(styles.backLink)],
          ['← All Boards'],
        ),
        AsyncData.matchDataSplitEmpty(model.boardDetail.data, {
          onIdle: () => h.empty,
          onLoading: () => loadingView(model.boardDetail, 'Loading Board…', h),
          onFailure: error => boardFailedView(error, h),
          onData: ({ board, boardColumns }) =>
            loadedView(model, layout, board, boardColumns, h),
        }),
      ],
    ),
)
