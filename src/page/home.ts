import { Html, HtmlBuilder } from 'foldkit/html'

import styles from './home.module.css'

export { styles as homeStyles }

type Repo = Readonly<{ name: string; description: string }>

const repos: ReadonlyArray<Repo> = [
  { name: 'tulsi-backend-rust', description: 'the API' },
  { name: 'tulsi-web-client', description: 'this web client' },
  { name: 'tulsi-grafana', description: 'the observability stack' },
  { name: 'tulsi-home', description: 'tickets, glossary and decisions' },
]

const builtWith: ReadonlyArray<string> = [
  'An API in Rust, with Axum and Postgres.',
  'This web client, with Foldkit and Effect.',
  'Hosting on Railway (the API), Cloudflare (the web client) and Neon (the database).',
  'Observability with Grafana, Prometheus, Tempo and Loki.',
]

const repoView = <Message>(repo: Repo, h: HtmlBuilder<Message>): Html =>
  h.li(
    [],
    [
      h.a(
        [
          h.Href(`https://github.com/teooliver/${repo.name}`),
          h.Class(styles.link),
        ],
        [repo.name],
      ),
      `: ${repo.description}`,
    ],
  )

type HomeConfig = Readonly<{
  /** `Page` stands alone and pads itself. `Shell` sits in the logged-in
   * layout, whose main area already has padding. */
  placement: 'Page' | 'Shell'
  /** A line above the heading, such as the logged-in User's welcome. */
  welcome?: string
  /** Where to go next: Log in and Register, or the User's Boards. Give it the
   * `actions` class to space it from the text around it. */
  actions: Html
}>

/** The Home page: what Tulsi is and what it's built with. Logged-in Users and
 * visitors see the same explanation, with different `actions`. */
export const homeView = <Message>(
  config: HomeConfig,
  h: HtmlBuilder<Message>,
): Html =>
  h.article(
    [
      h.Class(
        config.placement === 'Page'
          ? `${styles.home} ${styles.page}`
          : styles.home,
      ),
    ],
    [
      config.welcome === undefined
        ? h.empty
        : h.p([h.Class(styles.welcome)], [config.welcome]),
      h.h1([h.Class(styles.title)], ['Tulsi']),
      h.p(
        [h.Class(styles.lead)],
        [
          'Tulsi is a task management tool. You organise work into Tasks, ',
          'group them under Projects, and track their progress by moving them ',
          'through the Columns of a Kanban Board.',
        ],
      ),
      h.p(
        [h.Class(styles.warning)],
        [
          h.strong([], ['This is a demo.']),
          ' Everything in it, Users included, is deleted every night, so ',
          'don’t keep anything here you want to hold on to.',
        ],
      ),
      config.actions,
      h.section(
        [h.Class(styles.section)],
        [
          h.h2([h.Class(styles.heading)], ['How it’s built']),
          h.p([], ['Tulsi is a personal project, built with:']),
          h.ul(
            [h.Class(styles.list)],
            builtWith.map(item => h.li([], [item])),
          ),
        ],
      ),
      h.section(
        [h.Class(styles.section)],
        [
          h.h2([h.Class(styles.heading)], ['Source code']),
          h.ul(
            [h.Class(styles.list)],
            repos.map(repo => repoView(repo, h)),
          ),
        ],
      ),
    ],
  )
