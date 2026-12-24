import { Array, String } from 'effect'
import { AsyncData } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type Board } from '../../../api/generated'
import { DEFAULT_BOARD_LAYOUT } from '../../../domain/boardLayout'
import { boardRouter } from '../../../route'
import { failedView, loadingView, statusView } from '../../../ui/notice'
import { Message } from '../message'
import { type Model } from '../model'
import * as NewBoard from '../newBoard'
import styles from './boards.module.css'

// VIEW

const boardView = (board: Board, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    board.id,
    [],
    [
      h.a(
        [
          h.Href(
            boardRouter({ boardId: board.id, layout: DEFAULT_BOARD_LAYOUT }),
          ),
          h.Class(styles.boardLink),
        ],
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

export const view = (model: Model, h: HtmlBuilder<Message>): Html =>
  h.section(
    [],
    [
      h.div(
        [h.Class(styles.header)],
        [
          h.h1([h.Class(styles.title)], ['Boards']),
          h.submodel({
            slotId: 'new-board',
            model: model.newBoard,
            view: NewBoard.view,
            toParentMessage: message => Message.GotNewBoardMessage({ message }),
          }),
        ],
      ),
      AsyncData.matchDataSplitEmpty(model.boardList.data, {
        onIdle: () => h.empty,
        onLoading: () => loadingView(model.boardList, 'Loading Boards…', h),
        onFailure: () =>
          failedView(
            {
              text: 'The Boards could not be loaded.',
              onRetry: Message.ClickedRetryFetchBoards(),
            },
            h,
          ),
        onData: data => boardsView(data, h),
      }),
    ],
  )
