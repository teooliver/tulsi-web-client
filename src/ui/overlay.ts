import { Option } from 'effect'
import { Update } from 'foldkit'

import { Dialog } from '@foldkit/ui'

/** What Dialog and Popover both offer: an update, and open and close. */
type Overlay<OverlayModel, OverlayMessage> = Readonly<{
  update: (
    model: OverlayModel,
    message: OverlayMessage,
  ) => Update.ReturnWithOutMessage<
    OverlayModel,
    OverlayMessage,
    Dialog.OutMessage
  >
  open: (
    model: OverlayModel,
  ) => Update.ReturnWithOutMessage<
    OverlayModel,
    OverlayMessage,
    Dialog.OutMessage
  >
  close: (
    model: OverlayModel,
  ) => Update.ReturnWithOutMessage<
    OverlayModel,
    OverlayMessage,
    Dialog.OutMessage
  >
}>

type OverlayConfig<Model, Message, OverlayModel, OverlayMessage> = Readonly<{
  read: (model: Model) => OverlayModel
  write: (model: Model, nextOverlay: OverlayModel) => Model
  toParentMessage: (message: OverlayMessage) => Message
  onOpened?: Update.Step<Model, Message>
  onClosed?: Update.Step<Model, Message>
}>

type OverlayFolds<Model, Message, OverlayMessage> = Readonly<{
  fold: (model: Model, message: OverlayMessage) => Update.Return<Model, Message>
  open: Update.Step<Model, Message>
  close: Update.Step<Model, Message>
}>

const keepModel = <Model, Message>(
  stepModel: Model,
): Update.Return<Model, Message> => ({ model: stepModel })

/**
 * Wires a Dialog or Popover into its parent. `fold` handles the overlay's own
 * Messages; `open` and `close` are for the parent to open or close it.
 *
 * `onOpened` and `onClosed` run only when the overlay opens or closes by
 * itself (Escape, a click on the backdrop, its close button). When the parent
 * calls `open` or `close`, the parent already knows, so nothing else runs.
 */
export const overlayFolds = <Model, Message, OverlayModel, OverlayMessage>(
  overlay: Overlay<OverlayModel, OverlayMessage>,
  config: OverlayConfig<Model, Message, OverlayModel, OverlayMessage>,
): OverlayFolds<Model, Message, OverlayMessage> => {
  const read = (model: Model) => Option.some(config.read(model))

  const foldOverlayOutMessage = Dialog.OutMessage.match<
    Update.Step<Model, Message>
  >({
    Opened: () => config.onOpened ?? keepModel,
    Closed: () => config.onClosed ?? keepModel,
  })

  const foldParentStepOutMessage = Dialog.OutMessage.match<
    Update.Step<Model, Message>
  >({
    Opened: () => keepModel,
    Closed: () => keepModel,
  })

  const stepConfig = {
    read,
    write: config.write,
    toParentMessage: config.toParentMessage,
    foldOutMessage: foldParentStepOutMessage,
  }

  return {
    fold: Update.foldChild({
      update: overlay.update,
      read,
      write: config.write,
      toParentMessage: config.toParentMessage,
      foldOutMessage: foldOverlayOutMessage,
    }),
    open: Update.foldChildStep({ update: overlay.open, ...stepConfig }),
    close: Update.foldChildStep({ update: overlay.close, ...stepConfig }),
  }
}
