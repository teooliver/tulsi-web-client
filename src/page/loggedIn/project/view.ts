import { Array, Option, String } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type ApiError } from '../../../api/client'
import { type Project, type ProjectTask } from '../../../api/generated'
import { FIRST_PAGE, pageCount } from '../../../domain/paging'
import { boardRouter, projectRouter, taskRouter } from '../../../route'
import { textFieldView } from '../../../ui/form'
import { loadFailedView, loadingView, statusView } from '../../../ui/notice'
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
              [h.Href(boardRouter({ boardId })), h.Class(styles.boardLink)],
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
  { project, search, page, totalTasks }: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html => {
  const lastPage = pageCount(totalTasks)
  const linkTo = (target: number): string =>
    projectRouter({ projectId: project.id, search, page: target })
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

/**
 * Searches when the User presses Enter, not while they type. Hidden while there
 * is nothing to search: a Project without Tasks.
 */
const searchView = (
  { searchText }: Model,
  { search, totalTasks }: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html =>
  totalTasks === 0 && search === '' && searchText === ''
    ? h.empty
    : h.search(
        [h.Class(styles.search)],
        [
          h.form(
            [h.OnSubmit(Message.SubmittedSearch())],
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
          ),
        ],
      )

const noTasksText = ({ search, totalTasks }: ProjectDetails): string => {
  if (totalTasks > 0) {
    return 'There are no Tasks on this page.'
  }
  return search === ''
    ? 'This Project has no Tasks yet.'
    : `No Tasks match '${search}'.`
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
