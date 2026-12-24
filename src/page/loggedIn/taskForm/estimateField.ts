import { Html, HtmlBuilder } from 'foldkit/html'

import { ESTIMATE_RULE, isValidEstimateText } from '../../../domain/estimate'
import { textFieldView } from '../../../ui/form'

// VIEW

type EstimateFieldConfig<Message> = Readonly<{
  id: string
  value: string
  onInput: (value: string) => Message
}>

/**
 * Types an estimate; blank is no estimate. A text input rather than a number
 * one, which reports half-typed numbers as empty and depends on the browser's
 * language for the decimal separator.
 */
export const estimateFieldView = <Message>(
  config: EstimateFieldConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  textFieldView(
    {
      ...config,
      label: 'Estimate (optional)',
      type: 'text',
      inputMode: 'decimal',
      autocomplete: 'off',
      description: ESTIMATE_RULE,
      isInvalid: !isValidEstimateText(config.value),
    },
    h,
  )
