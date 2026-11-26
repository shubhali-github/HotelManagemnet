import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Empty, PageHead } from '../components/ui.jsx';
import { addLeave, deleteLeave } from '../services/api.js';
import { fmtDate, friendlyError, leaveDays, todayISO } from '../services/utils.js';
import { toast } from '../store/index.js';
import { LEAVE_TYPES } from './admin/Leaves.jsx';
import { useT } from '../i18n.js';

/** Any staff member can request leave from their phone; admin approves. */
export default function MyLeaves() {
  const t = useT();
  const leaves = useSelector((s) => s.data.myLeaves);
  const me = useSelector((s) => s.auth.profile);
  const [f, setF] = useState({ from: todayISO(), to: todayISO(), type: 'Casual', reason: '', halfDay: false });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const year = String(new Date().getFullYear());
  const taken = leaves.filter((l) => l.status === 'approved' && (l.from || '').startsWith(year)).reduce((s, l) => s + leaveDays(l), 0);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await addLeave({ ...f, to: f.to < f.from ? f.from : f.to, staffId: me.uid, staffName: me.name, branchId: me.branchId || '', status: 'pending' });
      toast(t('Leave request sent to admin'), 'success');
      setF({ ...f, reason: '' });
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
    setBusy(false);
  }

  return (
    <div>
      <PageHead title="My leave" sub={t('{n} day(s) approved in {y}', { n: taken, y: year })} />
      <div className="grid-2">
        <form className="card form form-2" onSubmit={submit}>
          <h3 className="span-2">{t('Request leave')}</h3>
          <label>{t('From')}<input type="date" value={f.from} onChange={set('from')} required /></label>
          <label>{t('To')}<input type="date" value={f.to} min={f.from} onChange={set('to')} /></label>
          <label>{t('Type')}<select value={f.type} onChange={set('type')}>{LEAVE_TYPES.map((x) => <option key={x} value={x}>{t(x)}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={f.halfDay} onChange={set('halfDay')} /> {t('Half day')}</label>
          <label className="span-2">{t('Reason')}<input value={f.reason} onChange={set('reason')} required /></label>
          <div className="span-2"><button className="btn btn-primary" disabled={busy}>{t('Send request')}</button></div>
        </form>
        <section className="card">
          <h3>{t('My requests')}</h3>
          {leaves.length === 0 ? (
            <Empty icon="🌴" title="No leave yet" />
          ) : (
            <ul className="plain-list">
              {[...leaves].sort((a, b) => (b.from || '').localeCompare(a.from || '')).map((l) => (
                <li key={l.id} className="row between leave-row">
                  <div>
                    <b>{fmtDate(l.from)}{l.to && l.to !== l.from ? ` → ${fmtDate(l.to)}` : ''}</b>
                    <div className="muted small">{t(l.type)} · {leaveDays(l)} {t('day(s)')}{l.reason ? ` · ${l.reason}` : ''}</div>
                  </div>
                  <div className="row gap-sm">
                    <Badge status={l.status} />
                    {l.status === 'pending' && (
                      <button className="icon-btn" title="Withdraw" onClick={() => deleteLeave(l.id).catch((e) => toast(friendlyError(e), 'error'))}>✕</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
