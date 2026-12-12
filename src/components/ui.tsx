import { useEffect, useRef, type ReactNode } from 'react';
import { create } from 'zustand';

interface ConfirmReq {
  title: string;
  body?: ReactNode;
  ok: string;
  cancel?: string;
  danger?: boolean;
  extra?: { label: string; value: string };
  resolve: (v: string | false) => void;
}

interface UiStore {
  toast: string | null;
  confirm: ConfirmReq | null;
}

const useUi = create<UiStore>(() => ({ toast: null, confirm: null }));

let toastTimer: number | undefined;
export function toast(message: string) {
  window.clearTimeout(toastTimer);
  useUi.setState({ toast: message });
  toastTimer = window.setTimeout(() => useUi.setState({ toast: null }), 2600);
}

/** 열려 있는 확인 창을 취소로 닫는다 (화면이 바뀌어 질문이 무의미해졌을 때) */
export function dismissAsk() {
  const c = useUi.getState().confirm;
  if (!c) return;
  useUi.setState({ confirm: null });
  c.resolve(false);
}

/** 확인 창. 확인하면 'ok', 추가 버튼은 그 value, 취소하면 false */
export function ask(req: Omit<ConfirmReq, 'resolve'>): Promise<string | false> {
  return new Promise((resolve) => useUi.setState({ confirm: { ...req, resolve } }));
}

export function UiLayer() {
  const { toast: t, confirm } = useUi();
  return (
    <>
      {confirm && <ConfirmDialog req={confirm} />}
      {t && (
        <div className="toast" role="status">
          {t}
        </div>
      )}
    </>
  );
}

function ConfirmDialog({ req }: { req: ConfirmReq }) {
  const done = (v: string | false) => {
    useUi.setState({ confirm: null });
    req.resolve(v);
  };
  return (
    <Dialog title={req.title} onClose={() => done(false)}>
      {req.body && <div className="muted small">{req.body}</div>}
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={() => done(false)}>
          {req.cancel ?? '취소'}
        </button>
        {req.extra && (
          <button className="btn" onClick={() => done(req.extra!.value)}>
            {req.extra.label}
          </button>
        )}
        <button className={`btn ${req.danger ? 'btn-omr' : 'btn-primary'}`} onClick={() => done('ok')} autoFocus>
          {req.ok}
        </button>
      </div>
    </Dialog>
  );
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={wide ? { width: 'min(720px, 100%)' } : undefined}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
