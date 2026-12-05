import type { I18n, MessageDescriptor } from '@lingui/core';
import { isValidElement, type ReactNode } from 'react';

/**
 * Text a kit component shows: a `msg` descriptor (translated when it renders, and its English kept for
 * telemetry ids), or something the caller already translated (`<Trans>…</Trans>`, a `t` string, a name).
 */
export type Text = MessageDescriptor | ReactNode;

/** Text for attributes (`aria-label`, `title`): a descriptor or an already translated string. */
export type Label = MessageDescriptor | string;

export function isDescriptor(text: unknown): text is MessageDescriptor {
  return typeof text === 'object' && text !== null && !isValidElement(text) && 'id' in text && typeof text.id === 'string';
}

/** A Text in the page language: `renderText(i18n, title)` with `i18n` from `useLingui()`. */
export function renderText(i18n: I18n, text: Text): ReactNode {
  return isDescriptor(text) ? i18n._(text) : text;
}

/** A Label as a string, for attributes. */
export function labelText(i18n: I18n, label: Label): string {
  return typeof label === 'string' ? label : i18n._(label);
}

/** The English source of a Text when it is a descriptor (telemetry ids stay the same in every language), else its own text. */
export function sourceText(text: Text): string | undefined {
  if (isDescriptor(text)) return text.message ?? text.id;
  return typeof text === 'string' ? text : undefined;
}
