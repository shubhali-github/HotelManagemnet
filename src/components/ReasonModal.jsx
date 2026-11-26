import { useState } from 'react';
import { Modal } from './ui.jsx';
import { useT } from '../i18n.js';

/**
 * Ask WHY before a risky action (cancel item, discount, void bill).
 * maxQty > 1 shows a quantity picker (e.g. remove 1 of 3 rotis).
 */
export default function ReasonModal({ title, text, reasons, maxQty = 1, danger = true, okLabel = 'Confirm', onClose, onConfirm }) {
  const t = useT();
  const [reason, setReason] = useState('');
  const [other, setOther] = useState('');
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const final = reason === '__other' ? other.trim() : reason;

  async function ok() {
    if (final.length < 3) return;
    setBusy(true);
    try {
      await onConfirm({ reason: final, qty });
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('Back')}</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy || final.length < 3} onClick={ok}>
            {busy ? '…' : t(okLabel)}
          </button>
        </>
      }
    >
      {text && <p className="muted">{text}</p>}
      {maxQty > 1 && (
        <div className="row gap qty-pick">
          <span>{t('Qty')}</span>
          <button className="btn btn-sm" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
          <b>{qty}</b>
          <button className="btn btn-sm" onClick={() => setQty(Math.min(maxQty, qty + 1))}>+</button>
          <span className="muted small">/ {maxQty}</span>
        </div>
      )}
      <p className="small"><b>{t('Reason (required)')}</b></p>
      <div className="reason-list">
        {reasons.map((r) => (
          <button key={r} type="button" className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{t(r)}</button>
        ))}
        <button type="button" className={`chip ${reason === '__other' ? 'on' : ''}`} onClick={() => setReason('__other')}>{t('Other')}</button>
      </div>
      {reason === '__other' && <input className="block" autoFocus value={other} onChange={(e) => setOther(e.target.value)} placeholder={t('Write the reason')} />}
      <p className="muted small">🛡 {t('Saved with your name and time. The owner can see it.')}</p>
    </Modal>
  );
}
