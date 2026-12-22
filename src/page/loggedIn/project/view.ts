import { Array, Option, String } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type ApiError } from '../../../api/client'
import { type Project, type ProjectTask } from '../../../api/generated'
import { boardRouter, taskRouter } from '../../../route'
import { loadFailedView, loadingView, statusView } from '../../../ui/notice'
import { Message } from './message'
import { type Model, type ProjectDetails } from './model'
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

const tasksView = (
  tasks: ReadonlyArray<ProjectTask>,
  h: HtmlBuilder<Message>,
): Html =>
  h.section(
    [h.Class(styles.tasks)],
    [
      h.h2(
        [h.Id('project-tasks-title'), h.Class(styles.sectionTitle)],
        ['Tasks'],
      ),
      Array.match(tasks, {
        onEmpty: () => statusView('This Project has no Tasks yet.', h),
        onNonEmpty: nonEmptyTasks => tasksTableView(nonEmptyTasks, h),
      }),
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
  { project, tasks }: ProjectDetails,
  h: HtmlBuilder<Message>,
): Html =>
  h.article(
    [h.Class(styles.project)],
    [headerView(project, h), tasksView(tasks, h)],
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
        onData: projectDetails => loadedView(projectDetails, h),
      }),
    ],
  ),
)
