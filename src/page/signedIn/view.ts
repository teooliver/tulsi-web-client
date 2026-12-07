import { Array, Match, Option, String } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import {
  type SignedInRoute,
  boardsRouter,
  homeRouter,
  projectsRouter,
  taskRouter,
} from '../../route'
import { notFoundView } from '../notFound'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import { Message } from './message'
import { Model } from './model'
import * as Boards from './page/boards'
import * as Projects from './page/projects'
import * as TaskPage from './task'
import styles from './view.module.css'

// VIEW

type NavItem = Readonly<{
  label: string
  href: string
  routeTag: SignedInRoute['_tag']
  nestedRouteTags: ReadonlyArray<SignedInRoute['_tag']>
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
    nestedRouteTags: [],
  },
]

/** Marks the link to the current page, or to the section it sits in. */
const currentAttributes = (
  item: NavItem,
  route: SignedInRoute,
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
  route: SignedInRoute,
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

const sidebarView = (route: SignedInRoute, h: HtmlBuilder<Message>): Html =>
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
          h.span([], [`Signed in as ${model.session.user.email}`]),
          Button.view(
            {
              onClick: Message.ClickedSignOut(),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(styles.signOut)],
                  ['Sign out'],
                ),
            },
            h,
          ),
        ],
      ),
    ],
  )

// TASK

const SHORT_TASK_ID_LENGTH = 8

/** The start of a Task's id, enough to tell Tasks apart at a glance. */
const shortTaskId = (taskId: string): string =>
  `#${String.slice(0, SHORT_TASK_ID_LENGTH)(taskId)}`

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

const taskDialogPanelView = (
  model: Model,
  taskId: string,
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
          h.a(
            [
              h.Href(taskRouter({ taskId })),
              h.Class(styles.taskLink),
              h.Title('Open this Task on its own page'),
            ],
            [shortTaskId(taskId)],
          ),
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
  maybeTaskId: Option.Option<string>,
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
          Option.match(
            Option.filter(maybeTaskId, () => render.isVisible),
            {
              onNone: () => [],
              onSome: taskId => taskDialogPanelView(model, taskId, render, h),
            },
          ),
        ),
    },
    toParentMessage: message => Message.GotTaskDialogMessage({ message }),
  })

/** A Board, with the Task the route names open in a dialog over it. */
const boardWithTaskView = (
  model: Model,
  maybeTaskId: Option.Option<string>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [],
    [
      h.submodel({
        slotId: 'board-page',
        model: model.boardPage,
        view: BoardPage.view,
        toParentMessage: message => Message.GotBoardPageMessage({ message }),
      }),
      taskDialogView(model, maybeTaskId, h),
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
                    h.h1(
                      [h.Class(styles.welcome)],
                      [`Welcome, ${model.session.user.name}.`],
                    ),
                  Boards: () => Boards.view(model, h),
                  Board: () => boardWithTaskView(model, Option.none(), h),
                  BoardConfig: () =>
                    h.submodel({
                      slotId: 'board-config-page',
                      model: model.boardConfigPage,
                      view: BoardConfigPage.view,
                      toParentMessage: message =>
                        Message.GotBoardConfigPageMessage({ message }),
                    }),
                  BoardTask: ({ taskId }) =>
                    boardWithTaskView(model, Option.some(taskId), h),
                  Task: () =>
                    taskPageView(
                      model,
                      { placement: 'Page', titleAttributes: [] },
                      h,
                    ),
                  Projects: () => Projects.view(model, h),
                  NotFound: ({ path }) =>
                    notFoundView(path, homeRouter(), 'Go home', h),
                }),
              ),
            ],
          ),
        ],
      ),
    ],
  ),
)
