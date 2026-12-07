import { useLayoutEffect, useState } from 'react';

// Only the temporary, same-origin phone renderer receives a copy of the active demo state.
export type PhoneFrame = HTMLIFrameElement & { prototypeState?: Map<string, unknown> };
const readers = new Map<string, () => unknown>();

export function capturePhoneState() {
  return structuredClone(new Map([...readers].map(([key, read]) => [key, read()])));
}

export function phoneInitial<T>(key: string, initial: () => T): T {
  const values = (window.frameElement as PhoneFrame | null)?.prototypeState;
  return values?.has(key) ? values.get(key) as T : initial();
}

export function usePhoneValue<T>(key: string, read: () => T) {
  useLayoutEffect(() => {
    readers.set(key, read);
    return () => { readers.delete(key); };
  }, [key, read]);
}

export function useDemoState<T>(key: string, initial: () => T) {
  const state = useState(() => phoneInitial(key, initial));
  usePhoneValue(key, () => state[0]);
  return state;
}
