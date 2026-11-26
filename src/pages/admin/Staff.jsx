import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Empty, Modal, PageHead, Switch } from '../../components/ui.jsx';
import { createStaff, updateStaff } from '../../services/api.js';
import { friendlyError, leaveDays, todayISO } from '../../services/utils.js';
import { toast } from '../../store/index.js';

export const DESIGNATIONS = [
  'Manager',
  'Captain',
  'Waiter',
  'Head Chef',
  'Cook',
  'Tandoor Cook',
  'Chinese Cook',
  'Kitchen Helper',
  'Cashier',
  'Cleaner',
  'Security',
  'Delivery Boy',
];
const ROLES = [
  { value: 'waiter', label: 'Waiter – takes orders' },
  { value: 'cook', label: 'Cook – kitchen screen' },
  { value: 'biller', label: 'Biller / Cashier – billing counter' },
  { value: 'manager', label: 'Branch manager – manages this branch', managers: true },
  { value: 'admin', label: 'Owner (admin) – all branches', owner: true },
];
const ROLE_FOR = { Waiter: 'waiter', Captain: 'waiter', 'Head Chef': 'cook', Cook: 'cook', 'Tandoor Cook': 'cook', 'Chinese Cook': 'cook', Cashier: 'biller', Biller: 'biller' };

const EMPTY = { name: '', phone: '', designation: 'Waiter', role: 'waiter', loginId: '', password: '', joinedOn: todayISO(), salary: '' };

export default function Staff() {
  const allStaff = useSelector((s) => s.data.staff);
  const branchId = useSelector((s) => s.data.branchId);
  const branches = useSelector((s) => s.data.branches);
  const [allBranches, setAllBranches] = useState(false);
  const leaves = useSelector((s) => s.data.leaves);
  const me = useSelector((s) => s.auth.profile);
  const features = useSelector((s) => s.data.hotel.features);
  const isOwner = me.role === 'admin' || me.role === 'super';
  const branchName = (id) => branches.find((b) => b.id === id)?.name || '';
  // staff of this branch (+ owners). The owner can look at every branch.
  const staff = allStaff.filter((s) => (isOwner && allBranches) || s.branchId === branchId || (!s.branchId && s.role === 'admin'));
  const shared = features.staffLogin === 'shared';
  const sharedLogin = staff.find((s) => s.shared && s.branchId === branchId);
  const [edit, setEdit] = useState(null);
  const [filter, setFilter] = useState('active');
  const [q, setQ] = useState('');

  const year = String(new Date().getFullYear());
  const leaveTaken = useMemo(() => {
    const m = {};
    for (const l of leaves)
      if (l.status === 'approved' && (l.from || '').startsWith(year)) m[l.staffId] = (m[l.staffId] || 0) + leaveDays(l);
    return m;
  }, [leaves, year]);

  const today = todayISO();
  const onLeaveToday = new Set(
    leaves.filter((l) => l.status === 'approved' && l.from <= today && (l.to || l.from) >= today).map((l) => l.staffId)
  );

  const list = staff
    .filter((s) => (filter === 'active' ? s.active : filter === 'inactive' ? !s.active : true))
    .filter((s) => `${s.name} ${s.designation} ${s.phone} ${s.loginId}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      <PageHead title="Staff" sub={`${staff.filter((s) => s.active).length} active staff members`}>
        {isOwner && branches.length > 1 && (
          <label className="check"><input type="checkbox" checked={allBranches} onChange={(e) => setAllBranches(e.target.checked)} /> All branches</label>
        )}
        <button className="btn btn-primary" onClick={() => setEdit({ ...EMPTY, branchId, hasLogin: !shared })}>+ Add staff</button>
      </PageHead>

      {shared && (
        <div className="card shared-card">
          <div className="grow">
            <h3>🧑‍🍳 Shared waiter login</h3>
            <p className="muted small">
              This hotel uses <b>one waiter login</b> on all waiter phones. Add waiters below as names only (no login);
              on the phone they tap their name before taking orders.
            </p>
          </div>
          {sharedLogin ? (
            <div className="shared-login">
              <span className="muted small">Login ID</span>
              <b>{sharedLogin.loginId}</b>
              <Switch
                checked={sharedLogin.active}
                label={sharedLogin.active ? 'Active' : 'Blocked'}
                onChange={(v) => updateStaff(sharedLogin.id, { active: v }).catch((e) => toast(friendlyError(e), 'error'))}
              />
            </div>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() =>
                setEdit({ ...EMPTY, branchId, name: `Waiters (${branchName(branchId) || 'shared'})`, designation: 'Shared login', role: 'waiter', loginId: branches.length > 1 ? `waiter-${branches.findIndex((b) => b.id === branchId) + 1}` : 'waiter', shared: true, hasLogin: true })
              }
            >
              Create shared login
            </button>
          )}
        </div>
      )}

      <div className="toolbar">
        <input className="search" placeholder="Search name, designation, phone…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {['active', 'inactive', 'all'].map((f) => (
            <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <Empty icon="👥" title="No staff here">Add waiters and cooks so they can log in from their phones.</Empty>
      ) : (
        <div className="cards-grid">
          {list.map((s) => (
            <div key={s.id} className={`card staff-card ${s.active ? '' : 'is-off'}`}>
              <div className="row gap">
                <div className={`avatar avatar-lg role-${s.role}`}>{s.name.slice(0, 1).toUpperCase()}</div>
                <div className="grow">
                  <strong>{s.name}</strong>
                  <div className="muted small">{s.designation}</div>
                </div>
                {onLeaveToday.has(s.id) && <Badge status="delayed">On leave</Badge>}
              </div>
              <dl className="kv">
                <dt>Login ID</dt><dd>{s.hasLogin === false ? <span className="muted">No app login</span> : s.loginId}</dd>
                <dt>Access</dt><dd className="cap">{s.shared ? 'Shared waiter phones' : s.role === 'admin' ? 'Owner' : s.role}</dd>
                {branches.length > 1 && (<><dt>Branch</dt><dd>{s.role === 'admin' ? 'All branches' : branchName(s.branchId) || '—'}</dd></>)}
                <dt>Phone</dt><dd>{s.phone ? <a href={`tel:${s.phone}`}>{s.phone}</a> : '—'}</dd>
                {features.leave && (<><dt>Leave {year}</dt><dd>{leaveTaken[s.id] || 0} day(s)</dd></>)}
              </dl>
              <div className="row between">
                <Switch
                  checked={s.active}
                  disabled={s.id === me.uid}
                  label={s.active ? 'Active' : 'Inactive'}
                  onChange={(v) => updateStaff(s.id, { active: v }).catch((e) => toast(friendlyError(e), 'error'))}
                />
                <button className="btn btn-sm" onClick={() => setEdit({ ...s })}>Edit</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {edit && <StaffForm initial={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function StaffForm({ initial, onClose }) {
  const isNew = !initial.id;
  const me = useSelector((s) => s.auth.profile);
  const hotel = useSelector((s) => s.data.hotelRaw);
  const branches = useSelector((s) => s.data.branches);
  const isOwner = me.role === 'admin' || me.role === 'super';
  const roleOptions = ROLES.filter((r) => (!r.owner || isOwner) && (!r.managers || (isOwner && hotel.branchMode === 'managers')) || r.value === initial.role);
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const data = {
        name: f.name.trim(),
        phone: f.phone || '',
        designation: f.designation,
        role: f.role,
        branchId: f.role === 'admin' ? '' : f.branchId || '',
        shared: !!f.shared,
        joinedOn: f.joinedOn || '',
        salary: f.salary ? Number(f.salary) : '',
      };
      if (isNew && f.hasLogin === false) {
        await createStaff({ ...data, hasLogin: false });
        toast(`${data.name} added`, 'success');
      } else if (isNew) {
        if (!/^[a-z0-9._-]+$/.test(f.loginId.toLowerCase()))
          throw new Error('Login ID: use only letters, numbers, dot, dash (no spaces).');
        await createStaff({ ...data, loginId: f.loginId, password: f.password });
        toast(`${data.name} added. Login ID: ${f.loginId.toLowerCase()}`, 'success', 6000);
      } else {
        await updateStaff(f.id, data);
        toast('Saved', 'success');
      }
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error', 6000);
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isNew ? 'Add staff member' : `Edit ${initial.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" form="staff-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <form id="staff-form" className="form form-2" onSubmit={save}>
        <label>Full name<input value={f.name} onChange={set('name')} required /></label>
        <label>Mobile<input type="tel" value={f.phone} onChange={set('phone')} placeholder="10-digit number" /></label>
        <label>
          Designation
          <input
            list="designations"
            value={f.designation}
            onChange={(e) => {
              const designation = e.target.value;
              const role = isNew && ROLE_FOR[designation] ? ROLE_FOR[designation] : f.role;
              setF({ ...f, designation, role, hasLogin: isNew && role !== 'waiter' ? true : f.hasLogin });
            }}
            required
          />
          <datalist id="designations">{DESIGNATIONS.map((d) => <option key={d} value={d} />)}</datalist>
        </label>
        <label>
          App access
          <select value={f.role} onChange={set('role')}>
            {roleOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        {f.role !== 'admin' && branches.length > 1 && (
          <label>
            Branch
            <select value={f.branchId || ''} onChange={set('branchId')} disabled={!isOwner} required>
              <option value="">—</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
        <label>Joined on<input type="date" value={f.joinedOn || ''} onChange={set('joinedOn')} /></label>
        <label>Monthly salary (₹)<input type="number" min="0" value={f.salary || ''} onChange={set('salary')} /></label>
        {isNew && !f.shared && (
          <label className="check span-2">
            <input type="checkbox" checked={f.hasLogin !== false} onChange={(e) => setF({ ...f, hasLogin: e.target.checked })} />
            Give this person their own app login
            {f.hasLogin === false && <span className="muted small"> — name only (shared waiter phone, cleaner, helper…)</span>}
          </label>
        )}
        {isNew && f.hasLogin !== false && (
          <>
            <label>Login ID<input value={f.loginId} onChange={set('loginId')} placeholder="e.g. ravi" autoCapitalize="none" required /></label>
            <label>Password<input type="text" value={f.password} onChange={set('password')} minLength={6} placeholder="min 6 characters" required /></label>
            <p className="muted small span-2">Share the Login ID and password with the staff member. They log in on their own phone.</p>
          </>
        )}
      </form>
    </Modal>
  );
}
