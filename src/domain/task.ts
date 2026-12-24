import { Array, Option } from 'effect'

import { type Task, type User } from '../api/generated'
import { isId } from './id'

/**
 * Whether a Task link names the Task by its id. Anything else in a link is
 * a Task Reference such as `WEB-42`; links that use the id still work.
 */
export const isTaskId = (taskIdOrReference: string): boolean =>
  isId(taskIdOrReference)

/** A Task's Assignee. None without one, or when it isn't among the Users. */
export const findAssignee = (
  users: ReadonlyArray<User>,
  task: Task,
): Option.Option<User> =>
  Array.findFirst(users, user => user.id === task.assigned_to)
