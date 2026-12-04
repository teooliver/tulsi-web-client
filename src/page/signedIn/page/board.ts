import { Array, Match, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type ApiError } from '../../../api/client'
import { type Board, type Column, type Task } from '../../../api/generated'
import { type BoardColumn, byPosition } from '../../../domain/board'
import { boardsRouter } from '../../../route'
import { failedView, statusView } from '../../../ui/notice'
import { Message } from '../message'
import { BoardDetail } from '../model'
import styles from './board.module.css'

// VIEW

const taskView = (task: Task, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    task.id,
    [h.Class(styles.task)],
    [
      h.h3([h.Class(styles.taskTitle)], [task.title]),
      String.isNonEmpty(task.description)
        ? h.p([h.Class(styles.taskDescription)], [task.description])
        : h.empty,
    ],
  )

const tasksView = (
  column: Column,
  tasks: ReadonlyArray<Task>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(tasks, {
    onEmpty: () => h.p([h.Class(styles.noTasks)], ['No Tasks']),
    onNonEmpty: tasks =>
      h.ul(
        [h.Class(styles.tasks), h.AriaLabel(`${column.name} Tasks`)],
        Array.map(tasks, task => taskView(task, h)),
      ),
  })

const taskCountLabel = (tasks: ReadonlyArray<Task>): string =>
  tasks.length === 1 ? '1 Task' : `${tasks.length} Tasks`

const columnView = (
  { column, tasks }: BoardColumn,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('li')(
    column.id,
    [h.Class(styles.column)],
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
      tasksView(column, tasks, h),
    ],
  )

const columnsView = (
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(Array.sort(boardColumns, byPosition), {
    onEmpty: () => statusView('This Board has no Columns yet.', h),
    onNonEmpty: boardColumns =>
      h.ol(
        [h.Class(styles.columns), h.AriaLabel('Columns')],
        Array.map(boardColumns, boardColumn => columnView(boardColumn, h)),
      ),
  })

const loadedView = (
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
          h.h1([h.Class(styles.title)], [board.name]),
          String.isNonEmpty(board.description)
            ? h.p([h.Class(styles.description)], [board.description])
            : h.empty,
        ],
      ),
      columnsView(boardColumns, h),
    ],
  )

const boardFailedView = (
  boardId: string,
  error: ApiError,
  h: HtmlBuilder<Message>,
): Html =>
  Match.value(error).pipe(
    Match.withReturnType<Html>(),
    Match.tag('NotFound', () => statusView('This Board does not exist.', h)),
    Match.orElse(() =>
      failedView(
        {
          text: 'The Board could not be loaded.',
          onRetry: Message.ClickedRetryFetchBoard({ boardId }),
        },
        h,
      ),
    ),
  )

export const view = (
  boardId: string,
  boardDetail: BoardDetail,
  h: HtmlBuilder<Message>,
): Html =>
  h.section(
    [],
    [
      h.a([h.Href(boardsRouter()), h.Class(styles.backLink)], ['← All Boards']),
      BoardDetail.match(boardDetail, {
        NotAsked: () => h.empty,
        Loading: () => statusView('Loading Board…', h),
        Failed: ({ error }) => boardFailedView(boardId, error, h),
        Loaded: ({ board, boardColumns }) => loadedView(board, boardColumns, h),
      }),
    ],
  )
