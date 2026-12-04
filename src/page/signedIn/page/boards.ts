import { Array, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button } from '@foldkit/ui'

import { type Board } from '../../../api/generated'
import { Message } from '../message'
import { BoardList } from '../model'
import styles from './boards.module.css'

// VIEW

const boardView = (board: Board, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    board.id,
    [h.Class(styles.board)],
    [
      h.h2([h.Class(styles.boardName)], [board.name]),
      String.isNonEmpty(board.description)
        ? h.p([h.Class(styles.boardDescription)], [board.description])
        : h.empty,
    ],
  )

const boardsView = (
  boards: ReadonlyArray<Board>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(boards, {
    onEmpty: () => h.p([h.Class(styles.status)], ['You have no Boards yet.']),
    onNonEmpty: boards =>
      h.ul(
        [h.Class(styles.list)],
        Array.map(boards, board => boardView(board, h)),
      ),
  })

const failedView = (h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(styles.failed), h.Role('alert')],
    [
      h.p([], ['The Boards could not be loaded.']),
      Button.view(
        {
          onClick: Message.ClickedRetryFetchBoards(),
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(styles.retry)],
              ['Try again'],
            ),
        },
        h,
      ),
    ],
  )

export const view = (boardList: BoardList, h: HtmlBuilder<Message>): Html =>
  h.section(
    [],
    [
      h.h1([h.Class(styles.title)], ['Boards']),
      BoardList.match(boardList, {
        NotAsked: () => h.empty,
        Loading: () => h.p([h.Class(styles.status)], ['Loading Boards…']),
        Failed: () => failedView(h),
        Loaded: ({ boards }) => boardsView(boards, h),
      }),
    ],
  )
