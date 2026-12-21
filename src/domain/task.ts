import { isId } from './id'

/**
 * Whether a Task link names the Task by its id. Anything else in a link is
 * a Task Reference such as `WEB-42`; links that use the id still work.
 */
export const isTaskId = (taskIdOrReference: string): boolean =>
  isId(taskIdOrReference)
