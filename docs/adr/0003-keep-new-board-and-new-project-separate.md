# Keep New Board and New Project as separate Submodels

The New Board and New Project dialogs (`src/page/signedIn/newBoard` and
`src/page/signedIn/newProject`) are the same today apart from names: a Name, a
Description and a Create button. We keep them as two Submodels, each with its
own Model, Messages, Command, update and tests. Boards and Projects are
different things in the glossary and we expect them to diverge (creating a
Board may set up its first Columns; a Project may gain fields a Board never
has). Two separate Submodels also make it obvious which code belongs to which.

What really is generic is shared below the Submodels instead: the Dialog
wiring (`src/ui/overlay.ts`), the dialog shell (`formDialogView` in
`src/ui/formDialog.ts`), and the submission rules (`src/ui/submission.ts`).

## Considered Options

- **One Submodel built by a function**, taking the created thing's Schema, the
  create Command and the text. The deepest option, but it would be the first
  Submodel built from a function here, and every later difference between
  Boards and Projects would need another setting.
- **One shared form Submodel without its own request**, which emits
  `Submitted { name, description }` and is told by its parent when the request
  succeeded or failed. This shares the request's state across the parent.

## Consequences

- The two `update.ts`, `message.ts` and `command.ts` files, their story tests
  and their wiring in `src/page/signedIn/update.ts` stay near-identical on
  purpose. Architecture reviews should not suggest merging them while this
  ADR stands.
- When the two start to differ, each Submodel changes on its own; the shared
  view takes each Submodel's fields as a list, so a new field goes only where
  it belongs.
