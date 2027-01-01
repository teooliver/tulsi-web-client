import { Option } from 'effect'
import {
  Command,
  Mount,
  click,
  expect,
  given,
  inside,
  label,
  role,
  scene,
  selector,
  type,
  withViewInputs,
} from 'foldkit/scene'
import { describe, test } from 'vitest'

import { Animation, Dialog } from '@foldkit/ui'

import { inProgress, toDo } from '../../../../testing/fixture'
import { drawerStyles } from '../../../../ui/drawer'
import { FetchProjects, FocusNewTaskButton } from './command'
import { Message } from './message'
import { init } from './model'
import { update } from './update'
import { view } from './view'

const sceneView = withViewInputs(view, {
  columns: [toDo.column, inProgress.column],
  maybeDefaultColumn: Option.some(toDo.column),
})

const newTaskDrawer = role('dialog', { name: 'New Task' })

/**
 * Opens the drawer with the New Task button. Each open and close starts a new
 * slide, numbered by `generation`. No Projects, so the Project picker never
 * renders.
 */
const openedDrawer = (generation: number) =>
  [
    click(role('button', { name: 'New Task' })),
    Command.resolve(
      FocusNewTaskButton,
      Message.CompletedFocusNewTaskButton({ columnId: toDo.column.id }),
    ),
    Mount.resolve(
      Dialog.AcquireResources,
      Dialog.Message.SucceededAcquireResources(),
    ),
    Command.resolveAll(
      [FetchProjects, Message.SucceededFetchProjects({ projects: [] })],
      [Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()],
      [
        Animation.WaitForPaint,
        Animation.Message.CompletedWaitForPaint({ generation }),
      ],
      [
        Animation.WaitForPaint,
        Animation.Message.CompletedWaitForPaint({ generation }),
      ],
      [
        Animation.WaitForAnimationSettled,
        Animation.Message.EndedAnimation({ generation }),
      ],
    ),
  ] as const

const closedDrawer = (generation: number) =>
  [
    Command.resolveAll(
      [
        Animation.WaitForPaint,
        Animation.Message.CompletedWaitForPaint({ generation }),
      ],
      [
        Animation.WaitForAnimationSettled,
        Animation.Message.EndedAnimation({ generation }),
      ],
    ),
    Mount.expectEnded(Dialog.AcquireResources),
    Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
    Command.expectNone(),
    expect(newTaskDrawer).not.toExist(),
  ] as const

// NOTE: with foldkit 0.170.0, once one scene in a file has ended the drawer's
// `AcquireResources` Mount, the next scene that ends it reports one more ended
// Mount than it rendered. So every way of closing the drawer is in one scene.
describe('closing the New Task drawer', () => {
  test('Cancel, the close button and the backdrop close it, and it reopens empty', () => {
    scene(
      { update, view: sceneView() },
      given(init()),
      ...openedDrawer(1),
      inside(
        newTaskDrawer,
        expect(label('Column')).toHaveValue(toDo.column.id),
        type(label('Title'), 'Ship it'),
        click(role('button', { name: 'Cancel' })),
      ),
      ...closedDrawer(2),
      ...openedDrawer(3),
      expect(label('Title')).toHaveValue(''),
      inside(newTaskDrawer, click(role('button', { name: 'Close' }))),
      ...closedDrawer(4),
      ...openedDrawer(5),
      click(selector(`.${drawerStyles.backdrop}`)),
      ...closedDrawer(6),
    )
  })
})
