import { Array, Option, String } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type ApiError } from '../../../api/client'
import { type Project, type ProjectTask } from '../../../api/generated'
import { DEFAULT_BOARD_LAYOUT } from '../../../domain/boardLayout'
import { FIRST_PAGE, pageCount } from '../../../domain/paging'
import { ANY, isNarrowed } from '../../../domain/shownTasks'
import { boardRouter, projectRouter, taskRouter } from '../../../route'
import { optionView, selectFieldView, textFieldView } from '../../../ui/form'
import {
  failedView,
  loadFailedView,
  loadingView,
  statusView,
} from '../../../ui/notice'
import * as RemoteData from '../../../ui/remoteData'
import {
  type BoardWithColumns,
  columnOptionViews,
  groupedColumnOptionViews,
} from '../taskForm'
import { Message } from './message'
import { type Model, type ProjectDetails, isUpToDate } from './model'
import styles from './view.module.css'

// VIEW

/**
 * Where a Task is: a link to its Board, and its Column, or "Not on a Board"
 * across both cells when it is in no Column. A missing field counts as `null`.
 */
const placementCells = (
  task: ProjectTask,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> =>
  Option.match(
    Option.all({
      boardId: Option.fromNullishOr(task.board_id),
      boardName: Option.fromNullishOr(task.board_name),
      columnName: Option.fromNullishOr(task.column_name),
    }),
    {
      onNone: () => [
        h.td([h.Colspan(2), h.Class(styles.notOnBoard)], ['Not on a Board']),
      ],
      onSome: ({ boardId, boardName, columnName }) => [
        h.td(
          [],
          [
            h.a(
              [
                h.Href(boardRouter({ boardId, layout: DEFAULT_BOARD_LAYOUT })),
                h.Class(styles.boardLink),
              ],
              [boardName],
            ),
          ],
        ),
        h.td([], [columnName]),
      ],
    },
  )

const taskRowView = (task: ProjectTask, h: HtmlBuilder<Message>): Html =>
  h.keyed('tr')(
    task.id,
    [],
    [
      h.td(
        [],
        [
          h.a(
            [
              h.Href(taskRouter({ taskIdOrReference: task.reference })),
              h.Class(styles.reference),
            ],
            [task.reference],
          ),
        ],
      ),
      h.td([], [task.title]),
      ...placementCells(task, h),
    ],
  )

const columnHeader = (label: string, h: HtmlBuilder<Message>): Html =>
  h.th([h.Scope('col')], [label])

const tasksTableView = (
  tasks: ReadonlyArray<ProjectTask>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(styles.tableWrapper)],
    [
      h.table(
        [h.Class(styles.table), h.AriaLabelledBy('project-tasks-title')],
        [
          h.thead(
            [],
            [
              h.tr(
                [],
                [
                  columnHeader('Task', h),
                  columnHeader('Title', h),
                  columnHeader('Board', h),
                  columnHeader('Column', h),
                ],
              ),
            ],
          ),
          h.tbody(
            [],
            Array.map(tasks, task => taskRowView(task, h)),
          ),
        ],
      ),
    ],
  )

/** A link to another page, or plain text when there is no such page. */
const pageLinkView = (
  label: string,
  maybeHref: Option.Option<string>,
  h: HtmlBuilder<Message>,
): Html =>
  Option.match(maybeHref, {
    onNone: () => h.span([h.Class(styles.pageLinkOff)], [label]),
    onSome: href => h.a([h.Href(href), h.Class(styles.pageLink)], [label]),
  })

/**
 * Moves between pages, when there is more than one. From past the last page,
 * Previous goes to the last page.
 */
const pagerView = (
  { project, shownTasks, totalTasks }: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html => {
  const { page } = shownTasks
  const lastPage = pageCount(totalTasks)
  const linkTo = (target: number): string =>
    projectRouter({ projectId: project.id, ...shownTasks, page: target })
  return lastPage === FIRST_PAGE && page === FIRST_PAGE
    ? h.empty
    : h.nav(
        [h.Class(styles.pager), h.AriaLabel('Pages of Tasks')],
        [
          pageLinkView(
            'Previous',
            page > FIRST_PAGE
              ? Option.some(linkTo(Math.min(page - 1, lastPage)))
              : Option.none(),
            h,
          ),
          h.span([h.Role('status')], [`Page ${page} of ${lastPage}`]),
          pageLinkView(
            'Next',
            page < lastPage ? Option.some(linkTo(page + 1)) : Option.none(),
            h,
          ),
        ],
      )
}

/** Searches when the User presses Enter, not while they type. */
const searchFormView = (searchText: string, h: HtmlBuilder<Message>): Html =>
  h.form(
    [h.Class(styles.searchForm), h.OnSubmit(Message.SubmittedSearch())],
    [
      textFieldView(
        {
          id: 'project-task-search',
          label: 'Search Tasks',
          type: 'search',
          autocomplete: 'off',
          value: searchText,
          onInput: value => Message.UpdatedSearch({ value }),
        },
        h,
      ),
    ],
  )

/**
 * The option for a picked Board or Column that isn't among the choices, so the
 * select never says "All" while Tasks are left out. The choices may still be
 * loading or have failed to, or the link may name one that is gone.
 */
const missingChoiceView = (
  { id, name }: Readonly<{ id: string; name: 'Board' | 'Column' }>,
  isAmongChoices: boolean,
  haveChoicesLoaded: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  id === ANY || isAmongChoices
    ? h.empty
    : optionView(
        {
          value: id,
          text: haveChoicesLoaded ? `Unknown ${name}` : `Picked ${name}`,
        },
        id,
        h,
      )

const boardSelectView = (
  boardId: string,
  maybeBoards: Option.Option<ReadonlyArray<BoardWithColumns>>,
  h: HtmlBuilder<Message>,
): Html => {
  const boards = Option.getOrElse(maybeBoards, () => [])
  return selectFieldView(
    {
      id: 'project-task-board',
      label: 'Board',
      value: boardId,
      onChange: value => Message.SelectedBoard({ boardId: value }),
    },
    [
      optionView({ value: ANY, text: 'All Boards' }, boardId, h),
      missingChoiceView(
        { id: boardId, name: 'Board' },
        Array.some(boards, ({ board }) => board.id === boardId),
        Option.isSome(maybeBoards),
        h,
      ),
      ...Array.map(boards, ({ board }) =>
        optionView({ value: board.id, text: board.name }, boardId, h),
      ),
    ],
    h,
  )
}

/** The picked Board's Columns, or every Board's, grouped by Board. */
const columnSelectView = (
  { boardId, columnId }: Readonly<{ boardId: string; columnId: string }>,
  maybeBoards: Option.Option<ReadonlyArray<BoardWithColumns>>,
  h: HtmlBuilder<Message>,
): Html => {
  const boards = Array.filter(
    Option.getOrElse(maybeBoards, () => []),
    ({ board }) => boardId === ANY || board.id === boardId,
  )
  return selectFieldView(
    {
      id: 'project-task-column',
      label: 'Column',
      value: columnId,
      onChange: value => Message.SelectedColumn({ columnId: value }),
    },
    [
      optionView({ value: ANY, text: 'All Columns' }, columnId, h),
      missingChoiceView(
        { id: columnId, name: 'Column' },
        Array.some(boards, ({ columns }) =>
          Array.some(columns, ({ id }) => id === columnId),
        ),
        Option.isSome(maybeBoards),
        h,
      ),
      ...(boardId === ANY
        ? groupedColumnOptionViews(boards, columnId, h)
        : Array.flatMap(boards, ({ columns }) =>
            columnOptionViews(columns, columnId, h),
          )),
    ],
    h,
  )
}

const boardsFailedView = (
  { boardChoices }: Model,
  h: HtmlBuilder<Message>,
): Html =>
  AsyncData.isFailure(boardChoices.data)
    ? failedView(
        {
          text: 'The Boards and Columns to pick from could not be loaded.',
          onRetry: Message.ClickedRetryFetchBoards(),
        },
        h,
      )
    : h.empty

/**
 * Narrows the Tasks by search, Board and Column. Hidden while there is nothing
 * to narrow: a Project without Tasks.
 */
const searchView = (
  model: Model,
  projectDetails: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html => {
  const { shownTasks, searchText } = model
  const maybeBoards = RemoteData.getData(model.boardChoices)
  const hasNoTasks =
    projectDetails.totalTasks === 0 && !isNarrowed(projectDetails.shownTasks)
  return hasNoTasks && !isNarrowed(shownTasks) && searchText === ''
    ? h.empty
    : h.search(
        [h.Class(styles.search)],
        [
          h.div(
            [h.Class(styles.searchFields)],
            [
              searchFormView(searchText, h),
              boardSelectView(shownTasks.boardId, maybeBoards, h),
              columnSelectView(shownTasks, maybeBoards, h),
            ],
          ),
          boardsFailedView(model, h),
        ],
      )
}

const noTasksText = ({ shownTasks, totalTasks }: ProjectDetails): string => {
  if (totalTasks > 0) {
    return 'There are no Tasks on this page.'
  }
  if (!isNarrowed(shownTasks)) {
    return 'This Project has no Tasks yet.'
  }
  const { search, boardId, columnId } = shownTasks
  const maybePlace =
    columnId !== ANY
      ? Option.some('in this Column')
      : boardId !== ANY
        ? Option.some('on this Board')
        : Option.none()
  const place = Option.match(maybePlace, {
    onNone: () => '',
    onSome: text => ` ${text}`,
  })
  return search === ''
    ? `This Project has no Tasks${place}.`
    : `No Tasks${place} match '${search}'.`
}

const tasksView = (
  model: Model,
  projectDetails: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html =>
  h.section(
    [h.Class(styles.tasks), h.AriaBusy(!isUpToDate(model, projectDetails))],
    [
      h.h2(
        [h.Id('project-tasks-title'), h.Class(styles.sectionTitle)],
        ['Tasks'],
      ),
      searchView(model, projectDetails, h),
      Array.match(projectDetails.tasks, {
        onEmpty: () => statusView(noTasksText(projectDetails), h),
        onNonEmpty: nonEmptyTasks => tasksTableView(nonEmptyTasks, h),
      }),
      projectDetails.totalTasks === 0 ? h.empty : pagerView(projectDetails, h),
    ],
  )

const headerView = (project: Project, h: HtmlBuilder<Message>): Html =>
  h.header(
    [],
    [
      h.p([h.Class(styles.prefix)], [project.prefix]),
      h.h1([h.Class(styles.title)], [project.name]),
      String.isNonEmpty(project.description)
        ? h.p([h.Class(styles.description)], [project.description])
        : h.empty,
    ],
  )

const loadedView = (
  model: Model,
  projectDetails: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html =>
  h.article(
    [h.Class(styles.project)],
    [
      headerView(projectDetails.project, h),
      tasksView(model, projectDetails, h),
    ],
  )

const projectFailedView = (error: ApiError, h: HtmlBuilder<Message>): Html =>
  loadFailedView(
    error,
    {
      notFoundText: 'This Project does not exist.',
      failedText: 'The Project could not be loaded.',
      onRetry: Message.ClickedRetryFetchProject(),
    },
    h,
  )

export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.div(
    [],
    [
      AsyncData.matchDataSplitEmpty(model.projectDetail.data, {
        onIdle: () => h.empty,
        onLoading: () =>
          loadingView(model.projectDetail, 'Loading Project…', h),
        onFailure: error => projectFailedView(error, h),
        onData: projectDetails => loadedView(model, projectDetails, h),
      }),
    ],
  ),
)
