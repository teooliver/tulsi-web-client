import { Number, Option, Schema } from 'effect'

/** How many Tasks a page of a Project's Tasks holds. */
export const PAGE_SIZE = 20

/** The number of a page in a paged list, counting from 1. */
export const PageNumber = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

export const FIRST_PAGE = 1

/** How many items come before a page. */
export const pageOffset = (page: number): number => (page - 1) * PAGE_SIZE

/** How many pages `total` items fill. An empty list still has one page. */
export const pageCount = (total: number): number =>
  Math.max(FIRST_PAGE, Math.ceil(total / PAGE_SIZE))

/** The page number in a link, unless it isn't one we can ask the API for. */
export const parsePageNumber = (text: string): Option.Option<number> =>
  Option.filter(
    /^[1-9][0-9]*$/.test(text) ? Number.parse(text) : Option.none(),
    page => globalThis.Number.isSafeInteger(pageOffset(page)),
  )
