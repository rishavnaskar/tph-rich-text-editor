import { useEffect, useMemo, useRef, useState } from 'react';
import {
  findMark,
  insertLinkCommand,
  isCollapsed,
  linkRangeAt,
  removeLinkCommand,
  requireBlock,
  sanitizeHref,
  setLinkCommand,
  sliceInline,
  toRange,
} from '@core';
import { useEditor } from '@react/EditorProvider';
import { OpenIcon, TrashIcon } from './icons';

export interface LinkPopoverProps {
  readonly anchorRect: DOMRect | null;
  onClose: () => void;
}

export function LinkPopover({ anchorRect, onClose }: LinkPopoverProps) {
  const { state, run, rootRef } = useEditor();
  const inputRef = useRef<HTMLInputElement | null>(null);

  // A caret inside a link edits that link; a caret outside one creates new text.
  const target = linkRangeAt(state);
  const existing = useMemo(() => {
    if (!target || isCollapsed(target)) return null;
    const range = toRange(state.doc, target);
    const block = requireBlock(state.doc, range.from.blockId);
    const runs = sliceInline(block.children, range.from.offset, range.to.offset);
    const mark = runs[0] ? findMark(runs[0].marks, 'link') : undefined;
    return mark?.type === 'link' ? mark.attrs.href : null;
  }, [state, target]);

  const needsText = target === null;
  const [href, setHref] = useState(existing ?? '');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  // The popover reads its target from the live selection every render, so if
  // that selection moves to a different link underneath it the field has to
  // follow. Keyed on the target, not on every render, so it never clears what
  // the user is part way through typing.
  const targetKey = target
    ? `${target.anchor.blockId}:${target.anchor.offset}-${target.head.blockId}:${target.head.offset}`
    : 'none';
  const lastTargetKey = useRef(targetKey);
  useEffect(() => {
    if (lastTargetKey.current === targetKey) return;
    lastTargetKey.current = targetKey;
    setHref(existing ?? '');
    setError(null);
  }, [targetKey, existing]);

  const close = () => {
    onClose();
    rootRef.current?.focus();
  };

  const submit = () => {
    const safe = sanitizeHref(href);
    if (safe === null) {
      setError('That does not look like a link we can open safely.');
      return;
    }
    const applied = needsText
      ? run(insertLinkCommand(label.trim() || safe, safe), 'insert link')
      : run(setLinkCommand(safe), 'set link');
    if (!applied) {
      setError('Nothing to link here.');
      return;
    }
    close();
  };

  const remove = () => {
    run(removeLinkCommand(), 'remove link');
    close();
  };

  const top = anchorRect ? anchorRect.bottom + 10 : 120;
  const left = anchorRect ? Math.max(12, anchorRect.left) : 120;

  return (
    <div
      className="popover"
      role="dialog"
      aria-label="Link"
      style={{ top, left }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          submit();
        }
      }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {needsText ? (
        <>
          <label className="popover-label" htmlFor="link-text">
            Text
          </label>
          <div className="popover-row" style={{ marginBottom: 10 }}>
            <input
              id="link-text"
              value={label}
              placeholder="Link text"
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
        </>
      ) : null}

      <label className="popover-label" htmlFor="link-href">
        Address
      </label>
      <div className="popover-row">
        <input
          id="link-href"
          ref={inputRef}
          value={href}
          placeholder="example.com"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error !== null}
          onChange={(event) => {
            setHref(event.target.value);
            setError(null);
          }}
        />
        <button type="button" className="button-primary" onClick={submit} disabled={!href.trim()}>
          {existing ? 'Update' : 'Apply'}
        </button>
      </div>

      {existing ? (
        <div className="popover-row" style={{ marginTop: 10 }}>
          <button type="button" className="button-ghost" onClick={remove}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 14, height: 14, display: 'inline-block' }}>
                <TrashIcon />
              </span>
              Remove
            </span>
          </button>
          <a
            className="button-ghost"
            href={existing}
            target="_blank"
            rel="noopener noreferrer nofollow"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
          >
            <span style={{ width: 14, height: 14, display: 'inline-block' }}>
              <OpenIcon />
            </span>
            Open
          </a>
        </div>
      ) : null}

      {error ? (
        <p className="popover-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="popover-hint">
          {needsText
            ? 'A bare address gets https:// added for you.'
            : 'Applying replaces any link already inside the selection.'}
        </p>
      )}
    </div>
  );
}
