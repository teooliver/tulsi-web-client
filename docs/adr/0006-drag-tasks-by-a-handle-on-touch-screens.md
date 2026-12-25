# Drag Tasks by a handle on touch screens

On a touch screen, each Task on a Board shows a drag handle. Dragging the
handle Moves or reorders the Task; swiping anywhere else on the Task scrolls,
and a tap opens it. With a mouse, a Task can be dragged from anywhere on it and
no handle shows.

A finger has one gesture, press and move, for both scrolling and dragging, and
the browser has to know which it is when the finger lands: `touch-action` is
read at the start of a touch. `DragAndDrop` from `@foldkit/ui` puts
`touch-action: none` on the whole Task, so every swipe on a Task started a
drag. In the list layout the rows fill the width of a phone, which left almost
nowhere to scroll from. A handle settles it by place: `touch-action: none` is
only on the handle. A mouse scrolls with its wheel, so it has no such conflict.

## Considered Options

- **Keep the whole Task draggable.** Needs no extra room, but people have to
  find a gap between Tasks to scroll from.
- **A long press to pick a Task up.** Takes no room either, but nothing on
  screen says it is there, and it needs a timer. By the time the timer ends,
  the browser has already read `touch-action` and may take the touch over to
  scroll. Worth another look if the handle takes too much room.
- **Show the handle to everyone, and drag only by it.** One rule for every
  pointer, but it takes away dragging from anywhere with a mouse and adds
  clutter where there is no conflict to solve.
- **Show it only where touch is the main input** (`pointer: coarse`). Hides it
  on laptops with a touch screen, where a finger could then drag nothing. We
  use `any-pointer: coarse`, so those laptops show it to mouse users too.

## Consequences

- The handle takes 44 by 44 CSS pixels, the size of a comfortable touch
  target, so Tasks have less room for text on a touch screen.
- The handle is only for pointers. It has no Tab stop and is hidden from screen
  readers; the keyboard controls on the Task itself do the same job.
- Only `pointerType: 'touch'` is limited to the handle. A pen can press
  anywhere, like a mouse, but the browser may take that press over to scroll.
- The browser can now interrupt a drag, which it reports with `pointercancel`.
  `DragAndDrop` doesn't listen for that, so `taskDrag.ts` does, and puts the
  Task back without saving.
- A finger that is dragging can't also scroll, so the Board has to scroll
  itself. `DragAndDrop` scrolls the page up and down; `taskDrag.ts` scrolls the
  Columns sideways, and updates where the Task would land as they move.
- All of this adjusts what `DragAndDrop` returns, in `taskDrag.ts` only. If
  Foldkit adds drag handles, `pointercancel` or sideways scrolling, use those
  and remove ours. Check `touchOnlyOnHandle` when upgrading `@foldkit/ui`,
  because it depends on the attributes `draggable` returns.
