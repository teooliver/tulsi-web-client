import { Array, Match, Option } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import { type BoardLayout } from '../../domain/boardLayout'
import {
  type LoggedInRoute,
  boardsRouter,
  homeRouter,
  projectsRouter,
  taskRouter,
} from '../../route'
import * as RemoteData from '../../ui/remoteData'
import { homeStyles, homeView } from '../home'
import { notFoundView } from '../notFound'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import * as EditTask from './editTask'
import { Message } from './message'
import { Model } from './model'
import * as Boards from './page/boards'
import * as Projects from './page/projects'
import * as ProjectPage from './project'
import * as TaskPage from './task'
import styles from './view.module.css'

// VIEW

type NavItem = Readonly<{
  label: string
  href: string
  routeTag: LoggedInRoute['_tag']
  nestedRouteTags: ReadonlyArray<LoggedInRoute['_tag']>
}>

const navItems: ReadonlyArray<NavItem> = [
  { label: 'Home', href: homeRouter(), routeTag: 'Home', nestedRouteTags: [] },
  {
    label: 'Boards',
    href: boardsRouter(),
    routeTag: 'Boards',
    nestedRouteTags: ['Board', 'BoardConfig', 'BoardTask'],
  },
  {
    label: 'Projects',
    href: projectsRouter(),
    routeTag: 'Projects',
    nestedRouteTags: ['Project'],
  },
]

/** Marks the link to the current page, or to the section it sits in. */
const currentAttributes = (
  item: NavItem,
  route: LoggedInRoute,
  h: HtmlBuilder<Message>,
) => {
  if (route._tag === item.routeTag) {
    return [h.AriaCurrent('page')]
  }
  if (Array.contains(item.nestedRouteTags, route._tag)) {
    return [h.AriaCurrent('true')]
  }
  return []
}

const navItemView = (
  item: NavItem,
  route: LoggedInRoute,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('li')(
    item.routeTag,
    [],
    [
      h.a(
        [
          h.Href(item.href),
          h.Class(styles.navLink),
          ...currentAttributes(item, route, h),
        ],
        [item.label],
      ),
    ],
  )

const sidebarView = (route: LoggedInRoute, h: HtmlBuilder<Message>): Html =>
  h.nav(
    [h.Class(styles.sidebar), h.AriaLabel('Main')],
    [
      h.ul(
        [h.Class(styles.navList)],
        navItems.map(item => navItemView(item, route, h)),
      ),
    ],
  )

const headerView = (model: Model, h: HtmlBuilder<Message>): Html =>
  h.header(
    [h.Class(styles.header)],
    [
      h.p([h.Class(styles.brand)], ['Tulsi']),
      h.div(
        [h.Class(styles.account)],
        [
          h.span([], [`Logged in as ${model.session.user.email}`]),
          Button.view(
            {
              onClick: Message.ClickedLogOut(),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(styles.logOut)],
                  ['Log out'],
                ),
            },
            h,
          ),
        ],
      ),
    ],
  )

// TASK

const taskPageView = (
  model: Model,
  inputs: TaskPage.ViewInputs,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: 'task-page',
    model: model.taskPage,
    view: TaskPage.view,
    viewInputs: inputs,
    toParentMessage: message => Message.GotTaskPageMessage({ message }),
  })

/** Links to the shown Task's own page once it is loaded. */
const taskLinkView = (model: Model, h: HtmlBuilder<Message>): Html =>
  Option.match(RemoteData.getData(model.taskPage.taskDetail), {
    onNone: () => h.span([]),
    onSome: ({ task }) =>
      h.a(
        [
          h.Href(taskRouter({ taskIdOrReference: task.reference })),
          h.Class(styles.taskLink),
          h.Title('Open this Task on its own page'),
        ],
        [task.reference],
      ),
  })

const taskDialogPanelView = (
  model: Model,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(styles.dialogBackdrop)]),
  h.div(
    [...render.panel, h.Class(styles.dialogPanel)],
    [
      h.div(
        [h.Class(styles.dialogBar)],
        [
          taskLinkView(model, h),
          h.button(
            [
              ...render.closeButton,
              h.Class(styles.dialogClose),
              h.AriaLabel('Close'),
            ],
            ['×'],
          ),
        ],
      ),
      taskPageView(
        model,
        { placement: 'Dialog', titleAttributes: render.title },
        h,
      ),
    ],
  ),
]

const taskDialogView = (
  model: Model,
  isTaskShown: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: 'task-dialog',
    model: model.taskDialog,
    view: Dialog.view,
    viewInputs: {
      toView: (render: Dialog.RenderInfo) =>
        h.dialog(
          [...render.dialog],
          isTaskShown && render.isVisible
            ? taskDialogPanelView(model, render, h)
            : [],
        ),
    },
    toParentMessage: message => Message.GotTaskDialogMessage({ message }),
  })

/** A Board, with the Task the route names open in a dialog over it. */
const boardWithTaskView = (
  model: Model,
  layout: BoardLayout,
  isTaskShown: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [],
    [
      h.submodel({
        slotId: 'board-page',
        model: model.boardPage,
        view: BoardPage.view,
        viewInputs: { layout },
        toParentMessage: message => Message.GotBoardPageMessage({ message }),
      }),
      taskDialogView(model, isTaskShown, h),
    ],
  )

export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.div(
    [],
    [
      headerView(model, h),
      h.div(
        [h.Class(styles.layout)],
        [
          sidebarView(model.route, h),
          h.main(
            [h.Class(styles.main)],
            [
              Match.value(model.route).pipe(
                Match.tagsExhaustive({
                  Home: () =>
                    homeView(
                      {
                        placement: 'Shell',
                        welcome: `Welcome, ${model.session.user.name}.`,
                        actions: h.div(
                          [h.Class(homeStyles.actions)],
                          [
                            h.a(
                              [
                                h.Href(boardsRouter()),
                                h.Class(homeStyles.primaryAction),
                              ],
                              ['Go to your Boards'],
                            ),
                          ],
                        ),
                      },
                      h,
                    ),
                  Boards: () => Boards.view(model, h),
                  Board: ({ layout }) =>
                    boardWithTaskView(model, layout, false, h),
                  BoardConfig: () =>
                    h.submodel({
                      slotId: 'board-config-page',
                      model: model.boardConfigPage,
                      view: BoardConfigPage.view,
                      toParentMessage: message =>
                        Message.GotBoardConfigPageMessage({ message }),
                    }),
                  BoardTask: ({ layout }) =>
                    boardWithTaskView(model, layout, true, h),
                  Task: () =>
                    taskPageView(
                      model,
                      { placement: 'Page', titleAttributes: [] },
                      h,
                    ),
                  Projects: () => Projects.view(model, h),
                  Project: () =>
                    h.submodel({
                      slotId: 'project-page',
                      model: model.projectPage,
                      view: ProjectPage.view,
                      toParentMessage: message =>
                        Message.GotProjectPageMessage({ message }),
                    }),
                  NotFound: ({ path }) =>
                    notFoundView(path, homeRouter(), 'Go home', h),
                }),
              ),
            ],
          ),
        ],
      ),
      h.submodel({
        slotId: 'edit-task',
        model: model.editTask,
        view: EditTask.view,
        toParentMessage: message => Message.GotEditTaskMessage({ message }),
      }),
    ],
  ),
)
