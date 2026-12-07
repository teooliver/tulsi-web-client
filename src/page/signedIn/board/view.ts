import { Array, Match, Option, String } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Popover } from '@foldkit/ui'

import { type ApiError } from '../../../api/client'
import { type Board, type Task } from '../../../api/generated'
import { type BoardColumn, byPosition } from '../../../domain/board'
import { boardConfigRouter, boardsRouter } from '../../../route'
import { failedView, statusView } from '../../../ui/notice'
import { Message } from './message'
import { BoardDetail, type FailedMove, Model } from './model'
import * as NewTask from './newTask'
import * as TaskDrag from './taskDrag'
import styles from './view.module.css'

// TASK

const taskContent = (
  task: Task,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.h3([h.Class(styles.taskTitle)], [task.title]),
  String.isNonEmpty(task.description)
    ? h.p([h.Class(styles.taskDescription)], [task.description])
    : h.empty,
]

const toTaskDragMessage = (message: TaskDrag.Message): Message =>
  Message.GotTaskDragMessage({ message })

const taskView = (
  taskDrag: TaskDrag.Model,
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
          openMessage: Message.SelectedTask({ taskId: task.id }),
        },
        h,
      ),
    ],
    taskContent(task, h),
  )

const taskSlotView = (
  taskDrag: TaskDrag.Model,
  columnId: string,
  slot: TaskDrag.TaskSlot,
  h: HtmlBuilder<Message>,
): Html =>
  TaskDrag.TaskSlot.match(slot, {
    Resting: ({ task, index }) =>
      taskView(taskDrag, columnId, task, index, styles.task, h),
    Carried: ({ task, index }) =>
      taskView(taskDrag, columnId, task, index, styles.carriedTask, h),
    DropPlaceholder: () =>
      h.keyed('li')('drop-placeholder', [
        h.Class(styles.dropPlaceholder),
        h.AriaHidden(true),
      ]),
  })

// COLUMN

const taskCountLabel = (tasks: ReadonlyArray<Task>): string =>
  tasks.length === 1 ? '1 Task' : `${tasks.length} Tasks`

const newTaskView = (
  newTask: NewTask.Model,
  boardColumn: BoardColumn,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: `new-task-${boardColumn.column.id}`,
    model: newTask,
    view: NewTask.view,
    viewInputs: {
      columnId: boardColumn.column.id,
      columnName: boardColumn.column.name,
    },
    toParentMessage: message => Message.GotNewTaskMessage({ message }),
  })

const columnView = (
  model: Model,
  boardColumns: ReadonlyArray<BoardColumn>,
  boardColumn: BoardColumn,
  h: HtmlBuilder<Message>,
): Html => {
  const { taskDrag } = model
  const { column, tasks } = boardColumn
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
        Array.map(slots, slot => taskSlotView(taskDrag, column.id, slot, h)),
      ),
      Array.isReadonlyArrayEmpty(slots)
        ? h.p([h.Class(styles.noTasks)], ['No Tasks'])
        : h.empty,
      newTaskView(model.newTask, boardColumn, h),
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

const keyboardControlsTable = (h: HtmlBuilder<Message>): Html =>
  h.table(
    [h.Class(styles.controlsTable)],
    [
      h.caption(
        [h.Class(styles.controlsCaption)],
        ['Moving Tasks with the keyboard'],
      ),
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
        Array.map(TaskDrag.keyboardControls, ({ keys, action }) =>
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
                      keyboardControlsTable(h),
                      h.p(
                        [h.Class(styles.shortcutNote)],
                        [
                          'Press ',
                          h.kbd(
                            [h.Class(styles.key)],
                            [KEYBOARD_CONTROLS_SHORTCUT],
                          ),
                          ' to show or hide these controls.',
                        ],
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
          `"${failedMove.taskTitle}" could not be moved, so it is back in ${failedMove.columnName}.`,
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
        task => h.div([h.Class(styles.ghostTask)], taskContent(task, h)),
        h,
      ),
    ],
  )

const boardFailedView = (error: ApiError, h: HtmlBuilder<Message>): Html =>
  Match.value(error).pipe(
    Match.withReturnType<Html>(),
    Match.tag('NotFound', () => statusView('This Board does not exist.', h)),
    Match.orElse(() =>
      failedView(
        {
          text: 'The Board could not be loaded.',
          onRetry: Message.ClickedRetryFetchBoard(),
        },
        h,
      ),
    ),
  )

export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.section(
    [],
    [
      h.a([h.Href(boardsRouter()), h.Class(styles.backLink)], ['← All Boards']),
      BoardDetail.match(model.boardDetail, {
        NotAsked: () => h.empty,
        Loading: () => statusView('Loading Board…', h),
        Failed: ({ error }) => boardFailedView(error, h),
        Loaded: ({ board, boardColumns }) =>
          loadedView(model, board, boardColumns, h),
      }),
    ],
  ),
)
