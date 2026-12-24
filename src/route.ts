import { Option, Schema, SchemaTransformation, pipe } from 'effect'
import { Route } from 'foldkit'
import { defineRouteUnion, literal, query, slash, string } from 'foldkit/route'

import { BoardLayout, DEFAULT_BOARD_LAYOUT } from './domain/boardLayout'
import { isId } from './domain/id'
import { FIRST_PAGE, parsePageNumber } from './domain/paging'
import { ANY, ShownTasks } from './domain/shownTasks'

export const AppRoute = defineRouteUnion({
  Home: {},
  Boards: {},
  Board: { boardId: Schema.String, layout: BoardLayout },
  BoardConfig: { boardId: Schema.String },
  /** A Task open over its Board. */
  BoardTask: {
    boardId: Schema.String,
    taskIdOrReference: Schema.String,
    layout: BoardLayout,
  },
  /** A Task, named by its Task Reference (`WEB-42`) or its id. */
  Task: { taskIdOrReference: Schema.String },
  Projects: {},
  /** A Project, showing some of its Tasks. */
  Project: { projectId: Schema.String, ...ShownTasks.fields },
  LogIn: {},
  Register: {},
  NotFound: { path: Schema.String },
})
export type AppRoute = typeof AppRoute.Type

export const LoggedOutRoute = AppRoute.subset([
  'Home',
  'LogIn',
  'Register',
  'NotFound',
])
export type LoggedOutRoute = typeof LoggedOutRoute.Type
export const isLoggedOutRoute = Schema.is(LoggedOutRoute)

export const LoggedInRoute = AppRoute.subset([
  'Home',
  'Boards',
  'Board',
  'BoardConfig',
  'BoardTask',
  'Task',
  'Projects',
  'Project',
  'NotFound',
])
export type LoggedInRoute = typeof LoggedInRoute.Type
export const isLoggedInRoute = Schema.is(LoggedInRoute)

export const homeRouter = pipe(Route.root, Route.mapTo(AppRoute.Home))
export const boardsRouter = pipe(
  literal('boards'),
  Route.mapTo(AppRoute.Boards),
)

const LIST_VIEW = 'list'

/**
 * How a Board's link lays out its Columns: `?view=list` for a list. A missing
 * or invalid value is the default layout, which links we build leave out.
 */
const BoardQuery = Schema.Struct({
  view: Schema.optionalKey(Schema.String),
}).pipe(
  Schema.decodeTo(
    Schema.Struct({ layout: BoardLayout }),
    SchemaTransformation.transform({
      decode: ({
        view,
      }: {
        readonly view?: string
      }): { readonly layout: BoardLayout } => ({
        layout: view === LIST_VIEW ? 'List' : DEFAULT_BOARD_LAYOUT,
      }),
      encode: ({ layout }: { readonly layout: BoardLayout }) =>
        layout === 'List' ? { view: LIST_VIEW } : {},
    }),
  ),
)

export const boardRouter = pipe(
  literal('boards'),
  slash(string('boardId')),
  query(BoardQuery),
  Route.mapTo(AppRoute.Board),
)
export const boardConfigRouter = pipe(
  literal('boards'),
  slash(string('boardId')),
  slash(literal('config')),
  Route.mapTo(AppRoute.BoardConfig),
)
export const boardTaskRouter = pipe(
  literal('boards'),
  slash(string('boardId')),
  slash(literal('tasks')),
  slash(string('taskIdOrReference')),
  query(BoardQuery),
  Route.mapTo(AppRoute.BoardTask),
)
export const taskRouter = pipe(
  literal('tasks'),
  slash(string('taskIdOrReference')),
  Route.mapTo(AppRoute.Task),
)
export const projectsRouter = pipe(
  literal('projects'),
  Route.mapTo(AppRoute.Projects),
)
/**
 * Which Tasks a Project's link shows, as in
 * `?q=login&board=<id>&column=<id>&page=2`. A missing or blank search finds
 * every Task, a missing or invalid Board or Column leaves none out, and a
 * missing or invalid page is the first page. Links we build leave these out.
 */
const ProjectQuery = Schema.Struct({
  q: Schema.optionalKey(Schema.String),
  board: Schema.optionalKey(Schema.String),
  column: Schema.optionalKey(Schema.String),
  page: Schema.optionalKey(Schema.String),
}).pipe(
  Schema.decodeTo(
    ShownTasks,
    SchemaTransformation.transform({
      decode: ({
        q = '',
        board = ANY,
        column = ANY,
        page,
      }: {
        readonly q?: string
        readonly board?: string
        readonly column?: string
        readonly page?: string
      }) => ({
        search: q.trim(),
        boardId: isId(board) ? board : ANY,
        columnId: isId(column) ? column : ANY,
        page: Option.getOrElse(
          Option.flatMap(Option.fromUndefinedOr(page), parsePageNumber),
          () => FIRST_PAGE,
        ),
      }),
      encode: ({ search, boardId, columnId, page }: ShownTasks) => ({
        ...(search === '' ? {} : { q: search }),
        ...(boardId === ANY ? {} : { board: boardId }),
        ...(columnId === ANY ? {} : { column: columnId }),
        ...(page === FIRST_PAGE ? {} : { page: `${page}` }),
      }),
    }),
  ),
)

export const projectRouter = pipe(
  literal('projects'),
  slash(string('projectId')),
  query(ProjectQuery),
  Route.mapTo(AppRoute.Project),
)
export const logInRouter = pipe(literal('log-in'), Route.mapTo(AppRoute.LogIn))
export const registerRouter = pipe(
  literal('register'),
  Route.mapTo(AppRoute.Register),
)

const routeParser = Route.oneOf(
  boardConfigRouter,
  boardTaskRouter,
  boardRouter,
  taskRouter,
  boardsRouter,
  projectRouter,
  projectsRouter,
  logInRouter,
  registerRouter,
  homeRouter,
)

export const urlToAppRoute = Route.parseUrlWithFallback(
  routeParser,
  AppRoute.NotFound,
)
