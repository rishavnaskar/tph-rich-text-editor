import { forwardRef } from 'react';
import type { ReactNode, MouseEvent } from 'react';

export interface ToolButtonProps {
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly pressed?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly tabIndex?: number | undefined;
  readonly children: ReactNode;
  readonly showLabel?: boolean | undefined;
  onActivate: () => void;
}

export const ToolButton = forwardRef<HTMLButtonElement, ToolButtonProps>(function ToolButton(
  { label, shortcut, pressed, disabled, tabIndex, children, showLabel, onActivate },
  ref,
) {
  // Keeping mousedown from landing means the editor never loses its selection,
  // which is what lets a toolbar act on the range the user can still see.
  const onMouseDown = (event: MouseEvent) => event.preventDefault();

  return (
    <button
      ref={ref}
      type="button"
      className="tool-button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      aria-keyshortcuts={shortcut}
      disabled={disabled}
      tabIndex={tabIndex}
      onMouseDown={onMouseDown}
      onClick={onActivate}
    >
      {children}
      {showLabel ? <span className="tool-button-label">{label}</span> : null}
    </button>
  );
});
