import { Schema } from 'effect'

/**
 * How a Board's page lays out its Columns. `Columns`: side by side, with a
 * card per Task. `List`: from top to bottom, with a compact row per Task.
 */
export const BoardLayout = Schema.Literals(['Columns', 'List'])
export type BoardLayout = typeof BoardLayout.Type

/** The layout of a link that doesn't name one. */
export const DEFAULT_BOARD_LAYOUT: BoardLayout = 'Columns'
