// Shared waiter login: one login on all waiter phones. Each phone remembers which waiter
// is using it, and every order is saved with that waiter's name (so waiter-wise sales still work).
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Modal } from './ui.jsx';
import { tenant } from '../tenant.js';
import { useT } from '../i18n.js';

const KEY = () => `hm-waiter-${tenant.branchId}`;
const EVT = 'hm-waiter-change';

function readPicked() {
  try {
    return JSON.parse(localStorage.getItem(KEY()) || 'null');
  } catch {
    return null;
  }
}
export function setPickedWaiter(w) {
  try {
    localStorage.setItem(KEY(), JSON.stringify(w));
  } catch {
    /* storage blocked: kept only for this page */
  }
  memory = w;
  window.dispatchEvent(new Event(EVT));
}
let memory = null;

/** Who is taking the order on this phone: { id, name } or null if a shared phone has not picked yet. */
export function useActingWaiter() {
  const profile = useSelector((s) => s.auth.profile);
  const [picked, setPicked] = useState(() => readPicked() || memory);
  useEffect(() => {
    const on = () => setPicked(readPicked() || memory);
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  if (!profile) return null;
  if (!profile.shared) return { id: profile.uid, name: profile.name };
  return picked;
}

export function WaiterPickerModal({ onClose, onPicked }) {
  const t = useT();
  const staff = useSelector((s) => s.data.staff);
  const waiters = staff
    .filter((s) => s.active && (s.role === 'waiter' || s.role === 'admin' || s.role === 'manager') && !s.shared && (!s.branchId || s.branchId === tenant.branchId))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Modal title="Who is using this phone?" onClose={onClose}>
      <p className="muted small">{t('Orders from this phone will be saved with this name. You can change it any time.')}</p>
      {waiters.length === 0 ? (
        <div className="alert alert-warn">{t('No waiters added yet. Ask the admin to add waiter names in Staff.')}</div>
      ) : (
        <div className="waiter-pick-grid">
          {waiters.map((w) => (
            <button
              key={w.id}
              className="waiter-pick"
              onClick={() => {
                const v = { id: w.id, name: w.name };
                setPickedWaiter(v);
                onPicked?.(v);
                onClose();
              }}
            >
              <span className={`avatar role-${w.role}`}>{w.name.slice(0, 1).toUpperCase()}</span>
              <b>{w.name}</b>
              <small className="muted">{w.designation}</small>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Small bar at the top on shared phones: "Ordering as Ravi · Change". */
export function WaiterBadge() {
  const t = useT();
  const w = useActingWaiter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={`waiter-badge ${w ? '' : 'is-empty'}`}>
        {w ? (
          <span>🧑‍🍳 {t('Ordering as')} <b>{w.name}</b></span>
        ) : (
          <span>🧑‍🍳 {t('Shared phone — choose your name before taking orders')}</span>
        )}
        <button className="btn btn-sm" onClick={() => setOpen(true)}>{w ? t('Change') : t('Choose name')}</button>
      </div>
      {open && <WaiterPickerModal onClose={() => setOpen(false)} />}
    </>
  );
}
