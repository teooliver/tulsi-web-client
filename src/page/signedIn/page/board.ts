import { Array, Match, Order, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type ApiError } from '../../../api/client'
import { type Board, type Column } from '../../../api/generated'
import { boardsRouter } from '../../../route'
import { failedView, statusView } from '../../../ui/notice'
import { Message } from '../message'
import { BoardDetail } from '../model'
import styles from './board.module.css'

// VIEW

const byPosition = Order.mapInput(
  Order.Number,
  (column: Column) => column.position,
)

const columnView = (column: Column, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    column.id,
    [h.Class(styles.column)],
    [h.h2([h.Class(styles.columnName)], [column.name])],
  )

const columnsView = (
  columns: ReadonlyArray<Column>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(Array.sort(columns, byPosition), {
    onEmpty: () => statusView('This Board has no Columns yet.', h),
    onNonEmpty: columns =>
      h.ol(
        [h.Class(styles.columns), h.AriaLabel('Columns')],
        Array.map(columns, column => columnView(column, h)),
      ),
  })

const loadedView = (
  board: Board,
  columns: ReadonlyArray<Column>,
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
      columnsView(columns, h),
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
        Loaded: ({ board, columns }) => loadedView(board, columns, h),
      }),
    ],
  )
