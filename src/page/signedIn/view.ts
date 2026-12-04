import { Match } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button } from '@foldkit/ui'

import { type SignedInRoute, boardsRouter, homeRouter } from '../../route'
import { notFoundView } from '../notFound'
import { Message } from './message'
import { Model } from './model'
import * as Boards from './page/boards'
import styles from './view.module.css'

// VIEW

type NavItem = Readonly<{
  label: string
  href: string
  routeTag: SignedInRoute['_tag']
}>

const navItems: ReadonlyArray<NavItem> = [
  { label: 'Home', href: homeRouter(), routeTag: 'Home' },
  { label: 'Boards', href: boardsRouter(), routeTag: 'Boards' },
]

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
          ...(route._tag === item.routeTag ? [h.AriaCurrent('page')] : []),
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
                  Boards: () => Boards.view(model.boardList, h),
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
