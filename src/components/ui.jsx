import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { dismissToast, setLang } from '../store/slices.js';
import { dishStyle } from '../services/utils.js';
import { LANGS, useT, useLang } from '../i18n.js';

export function Modal({ title, onClose, children, footer, wide }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{typeof title === 'string' ? t(title) : title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function DishImage({ dish, className = '' }) {
  const [broken, setBroken] = useState(false);
  if (dish.image && !broken)
    return (
      <img
        className={`dish-img ${className}`}
        src={dish.image}
        alt={dish.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  const { emoji, colors } = dishStyle(dish);
  return (
    <div
      className={`dish-img dish-img-fallback ${className}`}
      style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }}
      aria-label={dish.name}
    >
      <span>{emoji}</span>
    </div>
  );
}

export function VegMark({ veg }) {
  return <span className={`veg-mark ${veg ? 'veg' : 'nonveg'}`} title={veg ? 'Veg' : 'Non-veg'} />;
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className={`switch ${disabled ? 'is-disabled' : ''}`}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track"><span className="switch-thumb" /></span>
      {label && <span className="switch-label">{label}</span>}
    </label>
  );
}

const STATUS_TEXT = {
  new: 'New',
  cooking: 'Cooking',
  ready: 'Ready',
  served: 'Served',
  delayed: 'Will take time',
  unavailable: 'Not available',
  cancelled: 'Cancelled',
  moved: 'Moved',
  open: 'In kitchen',
  closed: 'Paid',
  free: 'Free',
  occupied: 'Occupied',
  reserved: 'Reserved',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};
export function Badge({ status, children }) {
  const t = useT();
  return <span className={`badge badge-${status}`}>{children || t(STATUS_TEXT[status] || status)}</span>;
}

export function Empty({ icon = '🍽️', title, children }) {
  const t = useT();
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{t(title)}</h3>
      {children && <div className="muted">{typeof children === 'string' ? t(children) : children}</div>}
    </div>
  );
}

export function PageHead({ title, sub, children }) {
  const t = useT();
  return (
    <div className="page-head">
      <div>
        <h1>{t(title)}</h1>
        {sub && <p className="muted">{typeof sub === 'string' ? t(sub) : sub}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

export function Toasts() {
  const toasts = useSelector((s) => s.ui.toasts);
  const dispatch = useDispatch();
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`} onClick={() => dispatch(dismissToast(t.id))}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Loader({ text = 'Loading…' }) {
  const t = useT();
  return (
    <div className="loader">
      <div className="spinner" />
      <span>{t(text)}</span>
    </div>
  );
}

/** EN / हि / म language switch. */
export function LangSwitch({ dark = false }) {
  const lang = useLang();
  const dispatch = useDispatch();
  return (
    <div className={`lang-switch ${dark ? 'dark' : ''}`} role="group" aria-label="Language">
      {LANGS.map((l) => (
        <button key={l.code} className={lang === l.code ? 'on' : ''} onClick={() => dispatch(setLang(l.code))} title={l.label}>
          {l.short}
        </button>
      ))}
    </div>
  );
}

/** true while the device has internet. */
export function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return on;
}
