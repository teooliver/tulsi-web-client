import { Schema } from 'effect'

import { FIRST_PAGE, PageNumber } from './paging'

/**
 * Which of a Project's Tasks its page shows: one page of those that match
 * `search` and are on the Board and in the Column. Each of the three is empty
 * when it leaves no Task out.
 */
export const ShownTasks = Schema.Struct({
  search: Schema.String,
  boardId: Schema.String,
  columnId: Schema.String,
  page: PageNumber,
})
export type ShownTasks = typeof ShownTasks.Type

/** The `boardId` or `columnId` that leaves no Task out. */
export const ANY = ''

/** The first page of all of a Project's Tasks. */
export const ALL_TASKS: ShownTasks = ShownTasks.make({
  search: '',
  boardId: ANY,
  columnId: ANY,
  page: FIRST_PAGE,
})

/** Whether both show the same page of the same Tasks. */
export const isSameShownTasks = (a: ShownTasks, b: ShownTasks): boolean =>
  a.search === b.search &&
  a.boardId === b.boardId &&
  a.columnId === b.columnId &&
  a.page === b.page

/** Whether Tasks may be left out, so none shown doesn't mean there are none. */
export const isNarrowed = ({
  search,
  boardId,
  columnId,
}: ShownTasks): boolean => search !== '' || boardId !== ANY || columnId !== ANY
