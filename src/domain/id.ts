const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Whether a value is shaped like the ids the API gives everything (UUIDs). */
export const isId = (value: string): boolean => UUID_PATTERN.test(value)
