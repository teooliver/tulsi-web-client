import { Array, Option, String } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Popover } from '@foldkit/ui'

import { type ApiError } from '../../../api/client'
import { type Board, type Task, type User } from '../../../api/generated'
import { type BoardColumn, byPosition } from '../../../domain/board'
import { estimateText } from '../../../domain/estimate'
import { findAssignee } from '../../../domain/task'
import { boardConfigRouter, boardsRouter } from '../../../route'
import { loadFailedView, loadingView } from '../../../ui/notice'
import * as RemoteData from '../../../ui/remoteData'
import { Message } from './message'
import { FailedMove, Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'
import styles from './view.module.css'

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

const taskContent = (
  task: Task,
  users: ReadonlyArray<User>,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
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

const toTaskDragMessage = (message: TaskDrag.Message): Message =>
  Message.GotTaskDragMessage({ message })

const taskView = (
  taskDrag: TaskDrag.Model,
  users: ReadonlyArray<User>,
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
          model: taskDrag,
          task,
          columnId,
          index,
          toParentMessage: toTaskDragMessage,
          openMessage: Message.SelectedTask({ reference: task.reference }),
        },
        h,
      ),
    ],
    taskContent(task, users, h),
  )

const taskSlotView = (
  taskDrag: TaskDrag.Model,
  users: ReadonlyArray<User>,
  columnId: string,
  slot: TaskDrag.TaskSlot,
  h: HtmlBuilder<Message>,
): Html =>
  TaskDrag.TaskSlot.match(slot, {
    Resting: ({ task, index }) =>
      taskView(taskDrag, users, columnId, task, index, styles.task, h),
    Carried: ({ task, index }) =>
      taskView(taskDrag, users, columnId, task, index, styles.carriedTask, h),
    DropPlaceholder: () =>
      h.keyed('li')('drop-placeholder', [
        h.Class(styles.dropPlaceholder),
        h.AriaHidden(true),
      ]),
  })

// COLUMN

const taskCountLabel = (tasks: ReadonlyArray<Task>): string =>
  tasks.length === 1 ? '1 Task' : `${tasks.length} Tasks`

const columnView = (
  model: Model,
  boardColumns: ReadonlyArray<BoardColumn>,
  boardColumn: BoardColumn,
  h: HtmlBuilder<Message>,
): Html => {
  const { taskDrag } = model
  const { column, tasks } = boardColumn
  const users = loadedUsers(model)
  const slots = TaskDrag.taskSlots(taskDrag, boardColumns, boardColumn)

  return h.keyed('li')(
    column.id,
    [
      h.Class(
        TaskDrag.isDropTarget(taskDrag, column.id)
          ? styles.dropTargetColumn
          : styles.column,
      ),
    ],
    [
      h.header(
        [h.Class(styles.columnHeader)],
        [
          h.h2([h.Class(styles.columnName)], [column.name]),
          h.span(
            [h.Class(styles.taskCount), h.AriaLabel(taskCountLabel(tasks))],
            [`${tasks.length}`],
          ),
        ],
      ),
      h.ul(
        [
          h.Class(styles.tasks),
          ...TaskDrag.columnAttributes(column.id, column.name),
        ],
        Array.map(slots, slot =>
          taskSlotView(taskDrag, users, column.id, slot, h),
        ),
      ),
      Array.isReadonlyArrayEmpty(slots)
        ? h.p([h.Class(styles.noTasks)], ['No Tasks'])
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
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(Array.sort(boardColumns, byPosition), {
    onEmpty: () => noColumnsView(board, h),
    onNonEmpty: sortedBoardColumns =>
      h.ol(
        [h.Class(styles.columns), h.AriaLabel('Columns')],
        Array.map(sortedBoardColumns, boardColumn =>
          columnView(model, boardColumns, boardColumn, h),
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
                        TaskDrag.keyboardControls,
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
              keyboardControlsView(model.keyboardControls, h),
              h.a(
                [
                  h.Href(boardConfigRouter({ boardId: board.id })),
                  h.Class(styles.configLink),
                ],
                ['⚙ Config'],
              ),
              newTaskView(model.newTask, boardColumns, h),
            ],
          ),
        ],
      ),
      Option.match(model.maybeFailedMove, {
        onNone: () => h.empty,
        onSome: failedMove => failedMoveView(failedMove, h),
      }),
      columnsView(model, board, boardColumns, h),
      TaskDrag.ghostView(
        model.taskDrag,
        boardColumns,
        task =>
          h.div(
            [h.Class(styles.ghostTask)],
            taskContent(task, loadedUsers(model), h),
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

export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.section(
    [],
    [
      h.a([h.Href(boardsRouter()), h.Class(styles.backLink)], ['← All Boards']),
      AsyncData.matchDataSplitEmpty(model.boardDetail.data, {
        onIdle: () => h.empty,
        onLoading: () => loadingView(model.boardDetail, 'Loading Board…', h),
        onFailure: error => boardFailedView(error, h),
        onData: ({ board, boardColumns }) =>
          loadedView(model, board, boardColumns, h),
      }),
    ],
  ),
)
