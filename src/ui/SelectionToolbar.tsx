import { useEffect, useState } from 'react';
import { isCollapsed, markTypeActive, toggleMarkCommand } from '@core';
import { MARK_SPECS, shortcutLabel } from '@core/schema';
import { modelSelectionRect } from '@dom/rects';
import { useEditor } from '@react/EditorProvider';
import { ToolButton } from './ToolButton';
import { useRovingFocus } from './useRovingFocus';
import { BoldIcon, CodeIcon, ItalicIcon, LinkIcon } from './icons';

const MARKS = [
  { type: 'bold' as const, icon: <BoldIcon /> },
  { type: 'italic' as const, icon: <ItalicIcon /> },
  { type: 'code' as const, icon: <CodeIcon /> },
];

/**
 * Positioned from the *model* selection mapped back out to client rects, not
 * from the browser selection. If the two ever disagreed, this bar would point
 * at the model - which is the point.
 */
export function SelectionToolbar({ onRequestLink }: { onRequestLink: () => void }) {
  const { state, run, rootRef, isApple, isPreviewing } = useEditor();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const roving = useRovingFocus(MARKS.length + 1);

  const collapsed = isCollapsed(state.selection);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || collapsed || isPreviewing) {
      setRect(null);
      return;
    }

    const update = () => setRect(modelSelectionRect(root, state.selection));
    update();

    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [rootRef, state.selection, state.doc, collapsed, isPreviewing]);

  if (!rect) return null;

  const width = 176;
  const left = Math.min(
    Math.max(8, rect.left + rect.width / 2 - width / 2),
    window.innerWidth - width - 8,
  );

  return (
    <div
      className="floating-toolbar"
      role="toolbar"
      aria-label="Selection formatting"
      style={{ top: Math.max(8, rect.top - 46), left }}
      onKeyDown={roving.onKeyDown}
    >
      {MARKS.map((entry, index) => {
        const spec = MARK_SPECS[entry.type];
        return (
          <ToolButton
            key={entry.type}
            ref={roving.register(index)}
            tabIndex={roving.tabIndexFor(index)}
            label={spec.label}
            shortcut={spec.shortcut ? shortcutLabel(spec.shortcut, isApple) : undefined}
            pressed={markTypeActive(state, entry.type)}
            onActivate={() =>
              run(toggleMarkCommand({ type: entry.type }), spec.label.toLowerCase())
            }
          >
            {entry.icon}
          </ToolButton>
        );
      })}
      <span className="toolbar-divider" aria-hidden="true" />
      <ToolButton
        ref={roving.register(MARKS.length)}
        tabIndex={roving.tabIndexFor(MARKS.length)}
        label="Link"
        shortcut={shortcutLabel('Mod-k', isApple)}
        pressed={markTypeActive(state, 'link')}
        onActivate={onRequestLink}
      >
        <LinkIcon />
      </ToolButton>
    </div>
  );
}
