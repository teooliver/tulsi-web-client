import { Array, Option, String, pipe } from 'effect'

/** Prefixes no Project may take: `TUL` names Tickets. */
export const RESERVED_PREFIXES: ReadonlyArray<string> = ['TUL']

const PREFIX_PATTERN = /^[A-Z][A-Z0-9]{1,4}$/

const MAX_PREFIX_LENGTH = 5
const SINGLE_WORD_PREFIX_LENGTH = 4

export const PREFIX_RULE =
  '2–5 capital letters or digits, starting with a letter.'

const isReserved = (prefix: string): boolean =>
  Array.contains(RESERVED_PREFIXES, prefix)

/**
 * Why a Prefix would be refused, if it would be. Mirrors the backend's rules:
 * 2–5 capital letters or digits, starting with a letter, and not reserved.
 */
export const prefixProblem = (prefix: string): Option.Option<string> => {
  if (isReserved(prefix)) {
    return Option.some(
      `${prefix} is reserved for Tickets. Pick another Prefix.`,
    )
  }
  if (!PREFIX_PATTERN.test(prefix)) {
    return Option.some(`A Prefix is ${PREFIX_RULE}`)
  }
  return Option.none()
}

export const isValidPrefix = (prefix: string): boolean =>
  Option.isNone(prefixProblem(prefix))

/** Capital letters and digits only, accents dropped (`Café` → `CAFE`). */
const toPrefixCharacters = (word: string): string =>
  word
    .normalize('NFD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

const startsWithLetter = (word: string): boolean => /^[A-Z]/.test(word)

/**
 * A Prefix to offer for a Project's name: the initials of its words
 * (`Mobile App` → `MA`), or the start of a single word (`Website` → `WEBS`).
 * Words before the first one starting with a letter are skipped. Empty when
 * the name has no valid Prefix to offer.
 */
export const suggestPrefix = (name: string): string => {
  const words = pipe(
    String.split(name, /\s+/),
    Array.map(toPrefixCharacters),
    Array.filter(String.isNonEmpty),
    Array.dropWhile(word => !startsWithLetter(word)),
  )
  const suggestion = Array.match(words, {
    onEmpty: () => '',
    onNonEmpty: ([first, ...rest]) =>
      Array.isArrayEmpty(rest)
        ? first.slice(0, SINGLE_WORD_PREFIX_LENGTH)
        : pipe(
            Array.map(words, word => word.charAt(0)),
            Array.join(''),
          ).slice(0, MAX_PREFIX_LENGTH),
  })
  return isValidPrefix(suggestion) ? suggestion : ''
}
