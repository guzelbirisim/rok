// Part of the lazy watchers chunk: may use @rok/shared at runtime.
import { maskMessage, type TelemetryEventProps } from '@rok/shared';
import { stackHash, topFrames } from './helpers';

/** A crash as `client_error` takes it: a code-like name, the masked message, a hash and the top frames. */
export function describeError(error: unknown): Omit<TelemetryEventProps['client_error'], 'kind' | 'route'> {
  const err = error instanceof Error ? error : null;
  const name = err && /^[A-Za-z][A-Za-z0-9_$]{0,39}$/.test(err.name) ? err.name : 'Error';
  const message = maskMessage(err ? err.message : String(error));
  const frames = topFrames(err?.stack);
  return { error: name, message, stackHash: stackHash(`${name}|${frames.join('|') || message}`), frames };
}
