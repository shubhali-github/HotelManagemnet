import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Empty, Modal, PageHead } from '../../components/ui.jsx';
import { addLeave, deleteLeave, updateLeave } from '../../services/api.js';
import { fmtDate, friendlyError, leaveDays, todayISO } from '../../services/utils.js';
import { toast } from '../../store/index.js';

export const LEAVE_TYPES = ['Casual', 'Sick', 'Paid', 'Unpaid', 'Festival', 'Emergency'];

export default function Leaves() {
  const allLeaves = useSelector((s) => s.data.leaves);
  const allStaff = useSelector((s) => s.data.staff);
  const branchId = useSelector((s) => s.data.branchId);
  // staff of the current branch (the owner switches branch at the top)
  const staff = allStaff.filter((s) => s.branchId === branchId);
  const leaves = useMemo(() => allLeaves.filter((l) => !l.branchId || l.branchId === branchId), [allLeaves, branchId]);
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [tab, setTab] = useState('all');
  const [adding, setAdding] = useState(false);

  const name = (l) => staff.find((s) => s.id === l.staffId)?.name || l.staffName || '—';
  const pending = leaves.filter((l) => l.status === 'pending');

  const list = useMemo(
    () =>
      leaves
        .filter((l) => (tab === 'pending' ? l.status === 'pending' : true))
        .filter((l) => tab === 'pending' || (l.from || '').slice(0, 7) <= month && (l.to || l.from || '').slice(0, 7) >= month)
        .sort((a, b) => (b.from || '').localeCompare(a.from || '')),
    [leaves, tab, month]
  );

  // Calendar for the month: who is on leave each day
  const calendar = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    const firstDow = new Date(y, m - 1, 1).getDay();
    const cells = Array.from({ length: firstDow }, () => null);
    for (let d = 1; d <= days; d++) {
      const iso = `${month}-${String(d).padStart(2, '0')}`;
      const who = leaves.filter((l) => l.status === 'approved' && l.from <= iso && (l.to || l.from) >= iso);
      cells.push({ d, iso, who });
    }
    return cells;
  }, [leaves, month]);

  const act = (fn, msg) => fn.then(() => toast(msg, 'success')).catch((e) => toast(friendlyError(e), 'error'));

  return (
    <div>
      <PageHead title="Leave management" sub="Approve requests, add leave, see who is off.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}>+ Add leave</button>
      </PageHead>

      <div className="toolbar">
        <div className="seg">
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Month</button>
          <button className={tab === 'pending' ? 'on' : ''} onClick={() => setTab('pending')}>
            Requests {pending.length > 0 && <span className="dot-count">{pending.length}</span>}
          </button>
        </div>
        {tab === 'all' && <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />}
      </div>

      {tab === 'all' && (
        <div className="card calendar">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="cal-dow">{d}</div>)}
          {calendar.map((c, i) =>
            c ? (
              <div key={i} className={`cal-day ${c.iso === todayISO() ? 'is-today' : ''}`}>
                <span className="cal-num">{c.d}</span>
                {c.who.slice(0, 3).map((l) => <span key={l.id} className="cal-chip" title={`${name(l)} · ${l.type}`}>{name(l).split(' ')[0]}</span>)}
                {c.who.length > 3 && <span className="cal-more">+{c.who.length - 3}</span>}
              </div>
            ) : (
              <div key={i} />
            )
          )}
        </div>
      )}

      {list.length === 0 ? (
        <Empty icon="🌴" title={tab === 'pending' ? 'No pending requests' : 'No leave this month'} />
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr><th>Staff</th><th>Dates</th><th>Days</th><th>Type</th><th>Reason</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {list.map((l) => (
                <tr key={l.id}>
                  <td><b>{name(l)}</b></td>
                  <td>{fmtDate(l.from)}{l.to && l.to !== l.from ? ` → ${fmtDate(l.to)}` : ''}</td>
                  <td>{leaveDays(l)}</td>
                  <td>{l.type}</td>
                  <td className="muted">{l.reason}</td>
                  <td><Badge status={l.status} /></td>
                  <td className="nowrap right">
                    {l.status === 'pending' && (
                      <>
                        <button className="btn btn-sm btn-success" onClick={() => act(updateLeave(l.id, { status: 'approved' }), 'Approved')}>Approve</button>{' '}
                        <button className="btn btn-sm btn-danger-soft" onClick={() => act(updateLeave(l.id, { status: 'rejected' }), 'Rejected')}>Reject</button>{' '}
                      </>
                    )}
                    <button className="icon-btn" title="Delete" onClick={() => confirm('Delete this leave entry?') && act(deleteLeave(l.id), 'Deleted')}>🗑</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding && <AddLeave staff={staff.filter((s) => s.active)} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddLeave({ staff, onClose }) {
  const [f, setF] = useState({ staffId: '', from: todayISO(), to: todayISO(), type: 'Casual', reason: '', halfDay: false });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function save(e) {
    e.preventDefault();
    const s = staff.find((x) => x.id === f.staffId);
    try {
      await addLeave({ ...f, to: f.to < f.from ? f.from : f.to, staffName: s?.name || '', branchId: s?.branchId || '', status: 'approved' });
      toast('Leave added', 'success');
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }
  return (
    <Modal
      title="Add leave"
      onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="leave-form">Save</button></>}
    >
      <form id="leave-form" className="form form-2" onSubmit={save}>
        <label className="span-2">
          Staff member
          <select value={f.staffId} onChange={set('staffId')} required>
            <option value="">Select…</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name} – {s.designation}</option>)}
          </select>
        </label>
        <label>From<input type="date" value={f.from} onChange={set('from')} required /></label>
        <label>To<input type="date" value={f.to} onChange={set('to')} min={f.from} /></label>
        <label>Type<select value={f.type} onChange={set('type')}>{LEAVE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={f.halfDay} onChange={set('halfDay')} /> Half day</label>
        <label className="span-2">Reason<input value={f.reason} onChange={set('reason')} /></label>
      </form>
    </Modal>
  );
}
