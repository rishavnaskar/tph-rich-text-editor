import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type MutableRefObject,
} from 'react';
import { createEditorState, setSelection, withHistoryBreak } from '@core/editor';
import type { EditorState } from '@core/editor';
import type { Command } from '@core/commands';
import type { Doc } from '@core/model';
import type { Selection } from '@core/selection';

export interface LogEntry {
  readonly id: number;
  readonly label: string;
  readonly time: number;
  /**
   * The complete editor state at this point, undo stack included - not just
   * the document. Restoring has to put the history back too, or the inverse
   * steps on the undo stack would be applied to a document they were never
   * computed against. Immutable state with structural sharing makes holding a
   * whole state per entry cost one pointer.
   */
  readonly state: EditorState;
  readonly docChanged: boolean;
}

export interface EditorContextValue {
  readonly state: EditorState;
  readonly rootRef: MutableRefObject<HTMLDivElement | null>;
  readonly isApple: boolean;
  readonly log: readonly LogEntry[];
  readonly previewIndex: number | null;
  /** The document being displayed: a history preview when one is selected. */
  readonly visibleDoc: Doc;
  readonly isPreviewing: boolean;
  run: (command: Command, label?: string) => boolean;
  replace: (next: EditorState, label: string) => void;
  syncSelection: (selection: Selection) => void;
  /** Closes the current undo group without producing a transaction. */
  endHistoryGroup: () => void;
  setPreviewIndex: (index: number | null) => void;
  restorePreview: () => void;
}

const EditorContext = createContext<EditorContextValue | null>(null);

const APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);

let nextLogId = 0;

export function EditorProvider({
  children,
  initialDoc,
}: {
  children: ReactNode;
  initialDoc?: Doc;
}) {
  const [state, setState] = useState<EditorState>(() => createEditorState(initialDoc));
  const [log, setLog] = useState<readonly LogEntry[]>(() => [
    { id: (nextLogId += 1), label: 'initial', time: Date.now(), state, docChanged: true },
  ]);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const previewingRef = useRef(false);
  previewingRef.current = previewIndex !== null;

  const record = useCallback((next: EditorState, previous: EditorState, label: string) => {
    setLog((entries) => [
      ...entries.slice(-199),
      {
        id: (nextLogId += 1),
        label,
        time: Date.now(),
        state: next,
        docChanged: next.doc !== previous.doc,
      },
    ]);
  }, []);

  const run = useCallback(
    (command: Command, label = 'command') => {
      // A preview is a read-only view of a past state. Refusing transactions
      // here rather than in each toolbar means a new control cannot forget to
      // check, and the banner's "editing is paused" stays true.
      if (previewingRef.current) return false;
      const previous = stateRef.current;
      const next = command(previous);
      if (!next || next === previous) return false;
      stateRef.current = next;
      setState(next);
      setPreviewIndex(null);
      record(next, previous, label);
      return true;
    },
    [record],
  );

  const replace = useCallback(
    (next: EditorState, label: string) => {
      const previous = stateRef.current;
      if (next === previous) return;
      stateRef.current = next;
      setState(next);
      setPreviewIndex(null);
      record(next, previous, label);
    },
    [record],
  );

  // Selection changes are frequent and uninteresting; they never reach the log.
  const syncSelection = useCallback((selection: Selection) => {
    const previous = stateRef.current;
    const next = setSelection(previous, selection);
    if (next === previous) return;
    stateRef.current = next;
    setState(next);
  }, []);

  const endHistoryGroup = useCallback(() => {
    const previous = stateRef.current;
    const next = withHistoryBreak(previous);
    if (next === previous) return;
    stateRef.current = next;
    setState(next);
  }, []);

  /**
   * Rolling back, not a new edit: the editor becomes exactly what it was at
   * that entry, and everything after it is discarded. Appending a "restore"
   * entry instead would leave the log claiming a history the document no
   * longer has.
   */
  const restorePreview = useCallback(() => {
    if (previewIndex === null) return;
    const entry = log[previewIndex];
    if (!entry) return;
    stateRef.current = entry.state;
    setState(entry.state);
    setLog((entries) => entries.slice(0, previewIndex + 1));
    setPreviewIndex(null);
  }, [log, previewIndex]);

  const value = useMemo<EditorContextValue>(() => {
    const preview = previewIndex === null ? null : (log[previewIndex] ?? null);
    return {
      state,
      rootRef,
      isApple: APPLE,
      log,
      previewIndex,
      visibleDoc: preview?.state.doc ?? state.doc,
      isPreviewing: preview !== null,
      run,
      replace,
      syncSelection,
      endHistoryGroup,
      setPreviewIndex,
      restorePreview,
    };
  }, [state, log, previewIndex, run, replace, syncSelection, endHistoryGroup, restorePreview]);

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useEditor must be used inside an EditorProvider');
  return value;
}
