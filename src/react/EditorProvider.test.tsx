// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { EditorProvider, useEditor } from './EditorProvider';
import { insertTextCommand, undoCommand } from '@core/commands';
import { blockText, doc, paragraph, text } from '@core/model';
import type { EditorContextValue } from './EditorProvider';

function mount() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <EditorProvider initialDoc={doc([paragraph([text('')])])}>{children}</EditorProvider>
  );
  return renderHook(() => useEditor(), { wrapper });
}

const currentText = (editor: EditorContextValue) => blockText(editor.state.doc.blocks[0]!);

/** Types three characters, leaving four log entries: initial, a, b, c. */
function typeAbc(result: { current: EditorContextValue }) {
  act(() => {
    result.current.run(insertTextCommand('a'), 'type');
  });
  act(() => {
    result.current.run(insertTextCommand('b'), 'type');
  });
  act(() => {
    result.current.run(insertTextCommand('c'), 'type');
  });
}

describe('transaction log', () => {
  it('starts with a single entry for the initial document', () => {
    const { result } = mount();
    expect(result.current.log).toHaveLength(1);
    expect(result.current.log[0]!.label).toBe('initial');
  });

  it('appends one entry per command', () => {
    const { result } = mount();
    typeAbc(result);
    expect(result.current.log).toHaveLength(4);
    expect(currentText(result.current)).toBe('abc');
  });

  it('does not log a bare selection change', () => {
    const { result } = mount();
    const before = result.current.log.length;
    act(() => {
      result.current.syncSelection({
        anchor: { blockId: result.current.state.doc.blocks[0]!.id, offset: 0 },
        head: { blockId: result.current.state.doc.blocks[0]!.id, offset: 0 },
      });
    });
    expect(result.current.log).toHaveLength(before);
  });
});

describe('previewing a past entry', () => {
  it('shows that entry’s document without changing the live state', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });

    expect(result.current.isPreviewing).toBe(true);
    expect(blockText(result.current.visibleDoc.blocks[0]!)).toBe('a');
    expect(currentText(result.current)).toBe('abc');
  });

  it('returns to live without touching the log', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.setPreviewIndex(null);
    });

    expect(result.current.isPreviewing).toBe(false);
    expect(result.current.log).toHaveLength(4);
  });
});

describe('a preview is read-only', () => {
  // The banner says "editing is paused". Enforcing that in run() rather than
  // in each toolbar means a control added later cannot forget to check.
  it('refuses a command while previewing', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });

    let applied = true;
    act(() => {
      applied = result.current.run(insertTextCommand('z'), 'type');
    });

    expect(applied).toBe(false);
    expect(currentText(result.current)).toBe('abc');
    expect(result.current.log).toHaveLength(4);
  });

  it('does not silently drop the user out of the preview', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.run(insertTextCommand('z'), 'type');
    });

    expect(result.current.isPreviewing).toBe(true);
    expect(result.current.previewIndex).toBe(1);
  });

  it('accepts commands again once back on live', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.setPreviewIndex(null);
    });
    act(() => {
      result.current.run(insertTextCommand('z'), 'type');
    });

    expect(currentText(result.current)).toBe('abcz');
  });
});

describe('restoring a past entry', () => {
  it('rolls the log back rather than appending to it', () => {
    const { result } = mount();
    typeAbc(result);
    expect(result.current.log).toHaveLength(4);

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.restorePreview();
    });

    expect(result.current.log).toHaveLength(2);
    expect(result.current.log[1]!.label).toBe('type');
    expect(result.current.previewIndex).toBeNull();
    expect(currentText(result.current)).toBe('a');
  });

  it('restores the whole editor state, undo stack included', () => {
    const { result } = mount();
    typeAbc(result);
    const target = result.current.log[1]!.state;

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.restorePreview();
    });

    // Reference equality, not a reconstruction: the editor becomes exactly the
    // state that entry recorded.
    expect(result.current.state).toBe(target);
    expect(result.current.state.history).toBe(target.history);
  });

  // The regression: restoring used to swap the document but keep the previous
  // history, so undo applied inverse steps to a document they were never
  // computed against and threw "Unknown block".
  it('leaves undo working after a restore', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.restorePreview();
    });

    expect(() =>
      act(() => {
        result.current.run(undoCommand(), 'undo');
      }),
    ).not.toThrow();
    expect(currentText(result.current)).toBe('');
  });

  it('continues the log from the restored point', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(1);
    });
    act(() => {
      result.current.restorePreview();
    });
    act(() => {
      result.current.run(insertTextCommand('z'), 'type');
    });

    expect(result.current.log).toHaveLength(3);
    expect(currentText(result.current)).toBe('az');
  });

  it('restoring the newest entry is a no-op on the log', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.setPreviewIndex(3);
    });
    act(() => {
      result.current.restorePreview();
    });

    expect(result.current.log).toHaveLength(4);
    expect(currentText(result.current)).toBe('abc');
  });

  it('does nothing when nothing is being previewed', () => {
    const { result } = mount();
    typeAbc(result);

    act(() => {
      result.current.restorePreview();
    });

    expect(result.current.log).toHaveLength(4);
    expect(currentText(result.current)).toBe('abc');
  });
});
