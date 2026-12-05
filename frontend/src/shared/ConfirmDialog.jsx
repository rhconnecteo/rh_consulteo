import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "Retour",
  onConfirm,
  onCancel,
}) {
  const cancelButtonRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    cancelButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onCancelRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div style={styles.backdrop}>
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        style={styles.dialog}
      >
        <span aria-hidden="true" style={styles.icon}>!</span>
        <h2 id="confirm-dialog-title" style={styles.title}>{title}</h2>
        <p id="confirm-dialog-message" style={styles.message}>{message}</p>
        <div style={styles.actions}>
          <button ref={cancelButtonRef} type="button" onClick={onCancel} style={styles.cancel}>
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} style={styles.confirm}>
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

const styles = {
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 30000,
    display: "grid",
    placeItems: "center",
    padding: 16,
    background: "rgba(10, 25, 30, .62)",
    backdropFilter: "blur(4px)",
  },
  dialog: {
    width: "min(480px, 100%)",
    padding: 26,
    border: "1px solid #e5e7eb",
    borderRadius: 18,
    background: "#fff",
    boxShadow: "0 24px 80px rgba(0, 0, 0, .28)",
    color: "#172b2b",
    fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
  },
  icon: {
    display: "grid",
    width: 42,
    height: 42,
    placeItems: "center",
    borderRadius: "50%",
    background: "#fee2e2",
    color: "#b91c1c",
    fontSize: 24,
    fontWeight: 800,
  },
  title: { margin: "16px 0 8px", fontSize: 20, fontWeight: 800 },
  message: { margin: 0, color: "#526365", lineHeight: 1.6, whiteSpace: "pre-line" },
  actions: { display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, marginTop: 24 },
  cancel: {
    minHeight: 42,
    padding: "0 16px",
    border: "1px solid #cbd5d3",
    borderRadius: 9,
    background: "#fff",
    color: "#273b3b",
    font: "inherit",
    fontWeight: 650,
    cursor: "pointer",
  },
  confirm: {
    minHeight: 42,
    padding: "0 16px",
    border: "1px solid #b91c1c",
    borderRadius: 9,
    background: "#b91c1c",
    color: "#fff",
    font: "inherit",
    fontWeight: 700,
    cursor: "pointer",
  },
};
