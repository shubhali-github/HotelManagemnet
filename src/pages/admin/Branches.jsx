// Owner (admin): the hotel's branches. Each branch has its own menu, tables, orders, bills and staff.
// How many branches is set by the super admin (maxBranches).
import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Modal, PageHead, Switch } from '../../components/ui.jsx';
import { saveBranch } from '../../services/api.js';
import { selectBranch } from '../../services/sync.js';
import { friendlyError } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT } from '../../i18n.js';

export default function Branches({ first = false }) {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotelRaw);
  const branches = useSelector((s) => s.data.branches);
  const branchId = useSelector((s) => s.data.branchId);
  const staff = useSelector((s) => s.data.staff);
  const me = useSelector((s) => s.auth.profile);
  const [edit, setEdit] = useState(null);
  const max = hotel.maxBranches || 1;
  const canAdd = me.role === 'super' || branches.length < max;
  const sorted = [...branches].sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));

  return (
    <div>
      <PageHead title="Branches" sub={t('{n} of {m} branches · each branch has its own menu, tables, orders and bills', { n: branches.length, m: max })}>
        <button className="btn btn-primary" disabled={!canAdd} onClick={() => setEdit({ name: '', code: '', address: '', phone: '', gstin: '', fssai: '', upi: '', active: true })}>
          + {t('Add branch')}
        </button>
      </PageHead>
      {first && branches.length === 0 && <div className="alert alert-info">{t('Add your first branch to start taking orders.')}</div>}
      {!canAdd && <div className="alert alert-warn">{t('Branch limit reached ({m}). Contact your service provider to add more.', { m: max })}</div>}
      <div className="branch-grid">
        {sorted.map((b) => {
          const people = staff.filter((s) => s.branchId === b.id && s.active).length;
          const manager = staff.find((s) => s.branchId === b.id && s.role === 'manager' && s.active);
          return (
            <div key={b.id} className={`card branch-card ${b.id === branchId ? 'is-current' : ''}`}>
              <div className="row between">
                <h3 className="m0">🏢 {b.name}</h3>
                <Badge status={b.active === false ? 'rejected' : 'ready'}>{b.active === false ? t('Closed') : t('Open')}</Badge>
              </div>
              <div className="muted small">
                {b.address || t('No address')} {b.phone && `· ${b.phone}`}
              </div>
              <div className="small">
                {t('Staff')}: {people}
                {hotel.branchMode === 'managers' && <> · {t('Manager')}: {manager ? manager.name : '—'}</>}
                {hotel.billSeries === 'branch' && <> · {t('Bill prefix')}: <b>{b.billPrefix || '—'}</b></>}
              </div>
              <div className="row gap-sm">
                {b.id !== branchId && b.active !== false && (
                  <button className="btn btn-sm btn-primary" onClick={() => selectBranch(b.id)}>{t('Open this branch')}</button>
                )}
                {b.id === branchId && <span className="pill pill-ok">✓ {t('Working in this branch')}</span>}
                <button className="btn btn-sm" onClick={() => setEdit(b)}>✎ {t('Edit')}</button>
              </div>
            </div>
          );
        })}
      </div>
      {edit && <BranchForm initial={edit} perBranchBills={hotel.billSeries === 'branch'} onClose={() => setEdit(null)} />}
    </div>
  );
}

function BranchForm({ initial, perBranchBills, onClose }) {
  const t = useT();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e?.preventDefault();
    if (!f.name.trim()) return;
    setBusy(true);
    try {
      const data = {
        name: f.name.trim(),
        address: f.address || '',
        phone: f.phone || '',
        gstin: (f.gstin || '').toUpperCase(),
        fssai: f.fssai || '',
        upi: f.upi || '',
        billPrefix: String(f.billPrefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4),
        active: f.active !== false,
        sort: Number(f.sort) || 0,
      };
      if (data.fssai && !/^\d{14}$/.test(data.fssai)) throw new Error('FSSAI number has 14 digits.');
      const id = await saveBranch(f.id, data);
      toast(t('Branch saved'), 'success');
      if (!f.id && id) selectBranch(id);
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      title={f.id ? `${t('Branch')} · ${initial.name}` : t('Add branch')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('Back')}</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>{t('Save')}</button>
        </>
      }
    >
      <form className="form form-2" onSubmit={save}>
        <label className="span-2">{t('Branch name')}<input value={f.name} onChange={set('name')} required placeholder="Ramtek / Nagpur – Sitabuldi" /></label>
        <label className="span-2">{t('Address (on bill)')}<textarea rows={2} value={f.address || ''} onChange={set('address')} /></label>
        <label>{t('Phone')}<input value={f.phone || ''} onChange={set('phone')} /></label>
        <label>{t('UPI ID (on bill)')}<input value={f.upi || ''} onChange={set('upi')} placeholder={t('blank = hotel UPI')} /></label>
        <label>GSTIN <span className="muted small">({t('blank = hotel GSTIN')})</span><input value={f.gstin || ''} onChange={set('gstin')} maxLength={15} /></label>
        <label>FSSAI<input value={f.fssai || ''} onChange={set('fssai')} maxLength={14} inputMode="numeric" /></label>
        {perBranchBills && (
          <label>{t('Bill prefix (max 4)')}<input value={f.billPrefix || ''} onChange={set('billPrefix')} maxLength={4} placeholder="RMT" /></label>
        )}
        <label>{t('Order in list')}<input type="number" value={f.sort || 0} onChange={set('sort')} /></label>
        <div className="span-2 feature-row">
          <div className="grow">
            <b>{t('Branch open')}</b>
            <div className="muted small">{t('Closed branches are hidden from the switcher; their data is kept.')}</div>
          </div>
          <Switch checked={f.active !== false} onChange={(v) => setF({ ...f, active: v })} />
        </div>
      </form>
    </Modal>
  );
}
