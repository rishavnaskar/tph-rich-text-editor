import { deserialize, serialize } from '@core';
import type { Doc } from '@core';

const KEY = 'tph-editor:doc';

export function loadDoc(): Doc | undefined {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === null ? undefined : deserialize(stored);
  } catch (error) {
    // A document we cannot parse is a document we refuse to half-render.
    console.warn('Discarding unreadable saved document:', error);
    localStorage.removeItem(KEY);
    return undefined;
  }
}

export function saveDoc(document: Doc): void {
  try {
    localStorage.setItem(KEY, serialize(document));
  } catch (error) {
    console.warn('Could not save document:', error);
  }
}

export function clearDoc(): void {
  localStorage.removeItem(KEY);
}
