import { Icon } from './Icon';
import styles from './Toast.module.css';

export interface ToastData {
  id: number;
  message: string;
  actionLabel?: string;
}

export interface ToastProps {
  toast: ToastData | null;
  onAction?: () => void;
  onDismiss: () => void;
}

/** Polite live region for trip confirmations and other brief outcomes. */
export function Toast({ toast, onAction, onDismiss }: ToastProps) {
  return (
    <div className={styles.region} aria-live="polite" aria-atomic="true">
      {toast ? (
        <div className={styles.toast} key={toast.id} data-testid="toast">
          <span className={styles.mark} aria-hidden="true" />
          <p className={styles.message}>{toast.message}</p>
          {toast.actionLabel && onAction ? (
            <button type="button" className={styles.action} onClick={onAction}>
              {toast.actionLabel}
            </button>
          ) : null}
          <button type="button" className={styles.close} onClick={onDismiss} aria-label="关闭提示">
            <Icon name="close" size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
