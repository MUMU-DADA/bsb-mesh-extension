/**
 * A question over the page, for what must not happen by a slip of the hand (replacing or retiring
 * an identity, resetting everything). Looks in the settings page's `style.css` (`.modal`).
 *
 * Closes on Escape and on a click beside it, unless it is busy.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from './kit';

export function Dialog(props: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  /** Something is under way: no closing meanwhile. */
  busy?: boolean;
  danger?: boolean;
  children: ComponentChildren;
  /** The buttons. */
  footer?: ComponentChildren;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  const close = () => {
    if (!props.busy) props.onClose();
  };
  return (
    <div
      class="modal-back"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        class={`modal small${props.danger ? ' danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-label={props.title}
        tabIndex={-1}
        ref={box}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
      >
        <header class="modal-head">
          <strong>{props.title}</strong>
          <button
            type="button"
            class="btn quiet icon-only"
            title={props.closeLabel}
            aria-label={props.closeLabel}
            disabled={props.busy}
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </header>
        <div class="modal-body dialog-body">{props.children}</div>
        {props.footer && <footer class="modal-foot">{props.footer}</footer>}
      </div>
    </div>
  );
}

/** A plain "are you sure": the text, and two buttons. */
export function ConfirmDialog(props: {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={props.title}
      closeLabel={props.cancelLabel}
      onClose={props.onClose}
      busy={props.busy}
      danger={props.danger}
      footer={
        <>
          <button type="button" class="btn" disabled={props.busy} onClick={props.onClose}>
            {props.cancelLabel}
          </button>
          <button
            type="button"
            class={`btn ${props.danger ? 'danger solid' : 'primary'}`}
            data-confirm
            disabled={props.busy}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </button>
        </>
      }
    >
      <p>{props.text}</p>
    </Dialog>
  );
}
