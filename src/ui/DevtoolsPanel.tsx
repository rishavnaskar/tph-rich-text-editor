import { useState } from 'react';
import { serialize } from '@core';
import { useEditor } from '@react/EditorProvider';

type Tab = 'model' | 'log';

const time = (value: number) =>
  new Date(value).toLocaleTimeString(undefined, { hour12: false }) +
  '.' +
  String(value % 1000).padStart(3, '0');

/**
 * The panel exists to make one claim checkable: what you see in the editor is
 * a projection of this JSON. The scrubber replays the document from the
 * transaction log, and the editor renders whatever frame is selected.
 */
export function DevtoolsPanel() {
  const { state, log, previewIndex, setPreviewIndex, restorePreview, visibleDoc } = useEditor();
  const [tab, setTab] = useState<Tab>('model');

  const index = previewIndex ?? log.length - 1;

  return (
    <aside className="panel" aria-label="Editor internals">
      <div className="panel-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className="panel-tab"
          aria-selected={tab === 'model'}
          onClick={() => setTab('model')}
        >
          Model
        </button>
        <button
          type="button"
          role="tab"
          className="panel-tab"
          aria-selected={tab === 'log'}
          onClick={() => setTab('log')}
        >
          Transactions ({log.length})
        </button>
      </div>

      <div className="panel-body">
        {tab === 'model' ? (
          <pre className="panel-json">{serialize(visibleDoc, 2)}</pre>
        ) : (
          <ul className="log-list">
            {log.map((entry, position) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="log-item"
                  data-selected={position === index}
                  data-noop={!entry.docChanged}
                  onClick={() => setPreviewIndex(position === log.length - 1 ? null : position)}
                >
                  <span className="log-index">{position}</span>
                  {entry.label}
                  <span className="log-time">{time(entry.time)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="panel-footer">
        <div className="panel-scrub">
          <label htmlFor="scrub" className="visually-hidden">
            Replay transactions
          </label>
          <input
            id="scrub"
            type="range"
            min={0}
            max={Math.max(0, log.length - 1)}
            value={index}
            onChange={(event) => {
              const next = Number(event.target.value);
              setPreviewIndex(next === log.length - 1 ? null : next);
            }}
          />
          <span>
            {index + 1}/{log.length}
          </span>
        </div>

        {previewIndex === null ? (
          <p className="panel-hint" style={{ margin: 0, fontSize: 12, color: 'var(--text-faint)' }}>
            {state.doc.blocks.length} blocks · {state.history.done.length} undo ·{' '}
            {state.history.undone.length} redo
          </p>
        ) : (
          <button type="button" className="button-primary" onClick={restorePreview}>
            Restore this state
          </button>
        )}
      </div>
    </aside>
  );
}
