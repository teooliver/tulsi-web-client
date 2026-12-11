const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Whether a Task link names the Task by its id. Anything else in a link is
 * a Task Reference such as `WEB-42`; links that use the id still work.
 */
export const isTaskId = (taskIdOrReference: string): boolean =>
  UUID_PATTERN.test(taskIdOrReference)
