/**
 * Turning Task History into sentences people can read.
 *
 * The API records a History Event's before and after values as they are
 * stored: text for a title, but ids for a Column, an Assignee or a Project.
 * `HistoryNames` holds what the ids refer to, and `describeHistoryEvent`
 * writes one sentence per History Event.
 */
import { Array, Match, Option, Schema, String, pipe } from 'effect'

import { Column, Project, type TaskHistory, User } from '../api/generated'

/** The Users, Projects and Columns a Task's History can refer to. */
export const HistoryNames = Schema.Struct({
  users: Schema.Array(User),
  projects: Schema.Array(Project),
  columns: Schema.Array(Column),
})
export type HistoryNames = typeof HistoryNames.Type

type Named = Readonly<{ id: string; name: string }>

const nameOf = (
  named: ReadonlyArray<Named>,
  missingName: string,
  id: string,
): string =>
  pipe(
    Array.findFirst(named, candidate => candidate.id === id),
    Option.match({ onNone: () => missingName, onSome: ({ name }) => name }),
  )

const presentValue = (
  value: string | null | undefined,
): Option.Option<string> =>
  Option.filter(Option.fromNullishOr(value), String.isNonEmpty)

/** How a value changed: set for the first time, replaced, or cleared. */
type Change = Readonly<{
  maybeBefore: Option.Option<string>
  maybeAfter: Option.Option<string>
}>

const changeOf = (
  event: TaskHistory,
  toName: (value: string) => string,
): Change => ({
  maybeBefore: Option.map(presentValue(event.old_value), toName),
  maybeAfter: Option.map(presentValue(event.new_value), toName),
})

type ChangeSentences = Readonly<{
  set: (after: string) => string
  replaced: (before: string, after: string) => string
  cleared: (before: string) => string
  unknown: string
}>

const describeChange = (
  { maybeBefore, maybeAfter }: Change,
  sentences: ChangeSentences,
): string =>
  Option.match(maybeAfter, {
    onSome: after =>
      Option.match(maybeBefore, {
        onNone: () => sentences.set(after),
        onSome: before => sentences.replaced(before, after),
      }),
    onNone: () =>
      Option.match(maybeBefore, {
        onNone: () => sentences.unknown,
        onSome: sentences.cleared,
      }),
  })

/** The User who made a change, or a stand-in once that User is deleted. */
export const actorName = (event: TaskHistory, names: HistoryNames): string =>
  Option.match(Option.fromNullishOr(event.user_id), {
    onNone: () => 'A deleted User',
    onSome: userId => nameOf(names.users, 'A deleted User', userId),
  })

/** One sentence saying who changed what in a Task. */
export const describeHistoryEvent = (
  event: TaskHistory,
  names: HistoryNames,
): string => {
  const actor = actorName(event, names)
  const userName = (id: string) => nameOf(names.users, 'a deleted User', id)
  const columnName = (id: string) =>
    nameOf(names.columns, 'a deleted Column', id)
  const projectName = (id: string) =>
    nameOf(names.projects, 'a deleted Project', id)

  return Match.value(event.event_type).pipe(
    Match.withReturnType<string>(),
    Match.when('TaskCreated', () => `${actor} created this Task`),
    Match.when('TaskDeleted', () => `${actor} deleted this Task`),
    Match.when('TitleChanged', () =>
      describeChange(
        changeOf(event, title => `"${title}"`),
        {
          set: after => `${actor} set the title to ${after}`,
          replaced: (before, after) =>
            `${actor} changed the title from ${before} to ${after}`,
          cleared: () => `${actor} cleared the title`,
          unknown: `${actor} changed the title`,
        },
      ),
    ),
    Match.when('DescriptionChanged', () =>
      describeChange(
        changeOf(event, description => description),
        {
          set: () => `${actor} added a description`,
          replaced: () => `${actor} changed the description`,
          cleared: () => `${actor} removed the description`,
          unknown: `${actor} changed the description`,
        },
      ),
    ),
    Match.when('ColumnChanged', () =>
      describeChange(changeOf(event, columnName), {
        set: after => `${actor} moved this Task to ${after}`,
        replaced: (before, after) =>
          `${actor} moved this Task from ${before} to ${after}`,
        cleared: before => `${actor} took this Task out of ${before}`,
        unknown: `${actor} moved this Task`,
      }),
    ),
    Match.when('AssignmentChanged', () =>
      describeChange(changeOf(event, userName), {
        set: after => `${actor} assigned this Task to ${after}`,
        replaced: (before, after) =>
          `${actor} changed the Assignee from ${before} to ${after}`,
        cleared: before => `${actor} removed ${before} as Assignee`,
        unknown: `${actor} changed the Assignee`,
      }),
    ),
    Match.when('ProjectChanged', () =>
      describeChange(changeOf(event, projectName), {
        set: after => `${actor} added this Task to ${after}`,
        replaced: (before, after) =>
          `${actor} changed the Project from ${before} to ${after}`,
        cleared: before => `${actor} removed this Task from ${before}`,
        unknown: `${actor} changed the Project`,
      }),
    ),
    Match.when('EstimateChanged', () =>
      describeChange(
        changeOf(event, estimate => estimate),
        {
          set: after => `${actor} set the estimate to ${after}`,
          replaced: (before, after) =>
            `${actor} changed the estimate from ${before} to ${after}`,
          cleared: () => `${actor} cleared the estimate`,
          unknown: `${actor} changed the estimate`,
        },
      ),
    ),
    Match.exhaustive,
  )
}
