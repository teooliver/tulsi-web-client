# Open a Task over its Board as a route, and push the Board's URL on close

A Task opened from a Board shows in a dialog over that Board, at its own URL,
`/boards/:boardId/tasks/:taskId`. The dialog is open exactly while the route is
`BoardTask`: the route is the only source of truth, and `changeRoute` opens or
closes the Dialog to match it. Because the dialog has its own URL, a refresh,
a shared link and the browser's Back and Forward buttons all show the same
thing. Clicking the Task's short id in the dialog goes to `/tasks/:taskId`,
which shows the same Task on a page of its own.

When a person closes the dialog (the close button, Esc or a click on the
backdrop), we **push** the Board's URL as a new history entry. After opening a
Task and closing it, the history is `Board, Board + Task, Board`, so pressing
Back from the Board opens the Task again. Trello works the same way.

## Considered Options

- **Go back in history (`history.back()`) on close.** Leaves the history as
  `Board` again, but only when the dialog was opened from the Board. A person who
  arrived from a shared link has nothing to go back to inside Tulsi: closing the
  dialog would leave the app, or land on whatever page they were on before.
  Telling the two cases apart needs state outside the Model.
- **Replace the URL on close.** Leaves the history as `Board, Board`. Back then
  goes from the Board to the same Board, which looks like Back did nothing.
- **Keep the dialog out of the URL** (open state only in the Model). Simplest,
  but a refresh or a shared link loses the open Task, and Back leaves the Board
  instead of closing the dialog.

## Consequences

- Opening or closing a Task over its Board does not fetch the Board again, and
  moving from the dialog to the Task page does not fetch the Task again.
  `changeRoute` compares the previous route with the new one to decide (see
  `wasShown` in `src/page/signedIn/update.ts`).
- Board and BoardTask render through the same view function, so the Board's
  DOM (and its scroll position) survives opening and closing the dialog.
- A route-driven close does not navigate. Only a close a person makes (the
  Dialog's `Closed` OutMessage while the route is still `BoardTask`) pushes the
  Board's URL.
- If repeated Back presses reopening dialogs becomes annoying, revisit the
  `history.back()` option. It would need the Model to record whether the dialog
  was opened from within the app.
