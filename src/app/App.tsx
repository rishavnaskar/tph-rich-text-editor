import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorProvider, useEditor } from '@react/EditorProvider';
import { EditorContent } from '@react/EditorContent';
import { Toolbar } from '@ui/Toolbar';
import { SelectionToolbar } from '@ui/SelectionToolbar';
import { SlashMenu } from '@ui/SlashMenu';
import { LinkPopover } from '@ui/LinkPopover';
import { DevtoolsPanel } from '@ui/DevtoolsPanel';
import { MoonIcon, PanelIcon, SunIcon } from '@ui/icons';
import { modelSelectionRect } from '@dom';
import { blockLength, isCollapsed, serialize, toHTML, toMarkdown } from '@core';
import { loadDoc, saveDoc } from './persistence';
import { sampleDoc } from './sampleDoc';
import './styles.css';

type Theme = 'light' | 'dark';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    const stored = localStorage.getItem('tph-editor:theme');
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset['theme'] = theme;
    localStorage.setItem('tph-editor:theme', theme);
  }, [theme]);

  return [theme, () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))];
}

function Workspace({ showPanel }: { showPanel: boolean }) {
  const { state, rootRef, isApple, isPreviewing, previewIndex, setPreviewIndex } = useEditor();
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkRect, setLinkRect] = useState<DOMRect | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  const openLink = useCallback(() => {
    const root = rootRef.current;
    setLinkRect(root ? modelSelectionRect(root, state.selection) : null);
    setLinkOpen(true);
  }, [rootRef, state.selection]);

  // Cmd/Ctrl-K lives here rather than in the keymap because it opens UI
  // rather than producing a transaction.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = isApple ? event.metaKey : event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!isPreviewing) openLink();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isApple, isPreviewing, openLink]);

  useEffect(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveDoc(state.doc), 400);
    return () => window.clearTimeout(saveTimer.current);
  }, [state.doc]);

  const selectionLabel = isCollapsed(state.selection)
    ? `caret ${state.selection.anchor.blockId}:${state.selection.anchor.offset}`
    : `${state.selection.anchor.blockId}:${state.selection.anchor.offset} → ${state.selection.head.blockId}:${state.selection.head.offset}`;

  // blockLength rather than blockText().length: no reason to build the
  // document's text just to count it.
  const characters = state.doc.blocks.reduce((n, block) => n + blockLength(block), 0);

  return (
    <div className="app-body" data-panel={showPanel}>
      <div className="editor-column">
        <div className="editor-shell">
          {isPreviewing ? (
            <div className="preview-banner" role="status">
              Viewing transaction {previewIndex! + 1} — editing is paused.
              <button
                type="button"
                className="button-ghost"
                style={{ marginLeft: 'auto' }}
                onClick={() => setPreviewIndex(null)}
              >
                Back to live
              </button>
            </div>
          ) : null}

          <Toolbar onRequestLink={openLink} />
          <EditorContent placeholder="Write something, or press / for blocks…" />

          <div className="status-bar">
            <span>{characters} chars</span>
            <span>{state.doc.blocks.length} blocks</span>
            <span>{selectionLabel}</span>
            <span>
              marks:{' '}
              {state.storedMarks
                ? `queued [${state.storedMarks.map((m) => m.type).join(', ')}]`
                : 'from document'}
            </span>
          </div>
        </div>
      </div>

      {showPanel ? <DevtoolsPanel /> : null}

      <SelectionToolbar onRequestLink={openLink} />
      <SlashMenu />
      {linkOpen ? <LinkPopover anchorRect={linkRect} onClose={() => setLinkOpen(false)} /> : null}
    </div>
  );
}

function ExportMenu() {
  const { state } = useEditor();

  const copy = (value: string, label: string) => {
    void navigator.clipboard.writeText(value).then(
      () => setStatus(`${label} copied`),
      () => setStatus('Clipboard unavailable'),
    );
  };
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 1800);
    return () => window.clearTimeout(timer);
  }, [status]);

  return (
    <>
      <button
        type="button"
        className="tool-button"
        onClick={() => copy(serialize(state.doc, 2), 'JSON')}
      >
        <span className="tool-button-label">JSON</span>
      </button>
      <button type="button" className="tool-button" onClick={() => copy(toHTML(state.doc), 'HTML')}>
        <span className="tool-button-label">HTML</span>
      </button>
      <button
        type="button"
        className="tool-button"
        onClick={() => copy(toMarkdown(state.doc), 'Markdown')}
      >
        <span className="tool-button-label">Markdown</span>
      </button>
      <span aria-live="polite" className="export-status">
        {status}
      </span>
    </>
  );
}

export function App() {
  const [theme, toggleTheme] = useTheme();
  const [showPanel, setShowPanel] = useState(true);
  const [initialDoc] = useState(() => loadDoc() ?? sampleDoc());

  return (
    <EditorProvider initialDoc={initialDoc}>
      <div className="app">
        <header className="app-header">
          <div className="app-brand">
            <h1 className="app-title">Rich-text editor core</h1>
            <p className="app-subtitle">Model is the source of truth; the DOM is a projection.</p>
          </div>
          <div className="app-header-spacer" />
          <div className="app-actions">
            <ExportMenu />
            <button
              type="button"
              className="tool-button"
              aria-pressed={showPanel}
              aria-label="Toggle internals panel"
              title="Toggle internals panel"
              onClick={() => setShowPanel((v) => !v)}
            >
              <PanelIcon />
            </button>
            <button
              type="button"
              className="tool-button"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title="Toggle theme"
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </header>

        <Workspace showPanel={showPanel} />
      </div>
    </EditorProvider>
  );
}
