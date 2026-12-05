import { Array, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type Board } from '../../../api/generated'
import { boardRouter } from '../../../route'
import { failedView, statusView } from '../../../ui/notice'
import { Message } from '../message'
import { BoardList } from '../model'
import styles from './boards.module.css'

// VIEW

const boardView = (board: Board, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    board.id,
    [],
    [
      h.a(
        [h.Href(boardRouter({ boardId: board.id })), h.Class(styles.boardLink)],
        [
          h.h2([h.Class(styles.boardName)], [board.name]),
          String.isNonEmpty(board.description)
            ? h.p([h.Class(styles.boardDescription)], [board.description])
            : h.empty,
        ],
      ),
    ],
  )

const boardsView = (
  boards: ReadonlyArray<Board>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(boards, {
    onEmpty: () => statusView('You have no Boards yet.', h),
    onNonEmpty: boards =>
      h.ul(
        [h.Class(styles.list)],
        Array.map(boards, board => boardView(board, h)),
      ),
  })

export const view = (boardList: BoardList, h: HtmlBuilder<Message>): Html =>
  h.section(
    [],
    [
      h.h1([h.Class(styles.title)], ['Boards']),
      BoardList.match(boardList, {
        NotAsked: () => h.empty,
        Loading: () => statusView('Loading Boards…', h),
        Failed: () =>
          failedView(
            {
              text: 'The Boards could not be loaded.',
              onRetry: Message.ClickedRetryFetchBoards(),
            },
            h,
          ),
        Loaded: ({ boards }) => boardsView(boards, h),
      }),
    ],
  )
