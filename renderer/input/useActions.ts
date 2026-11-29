import { createContext, useContext, useEffect, useRef } from 'react';
import type { Action } from '../../shared/types';
import type { InputManager } from './input';

export const InputContext = createContext<InputManager | null>(null);

/**
 * Routes actions to `handler` while `active` is true. Only one screen should be active at a time
 * (the top of the screen stack).
 */
export function useActions(handler: (a: Action) => void, active = true): void {
  const input = useContext(InputContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!input || !active) return;
    const h = (a: Action) => ref.current(a);
    input.setHandler(h);
    return () => input.clearHandler(h);
  }, [input, active]);
}
