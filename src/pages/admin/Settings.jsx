import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { PageHead } from '../../components/ui.jsx';
import { saveBranch, saveHotel } from '../../services/api.js';
import { friendlyError } from '../../services/utils.js';
import { appUrl } from '../../tenant.js';
import { toast } from '../../store/index.js';
import { FEATURE_LIST } from '../super/SuperConsole.jsx';
import { PrinterSetup } from '../../components/Receipt.jsx';
import { taxModeOf } from '../../billing.js';

const BILL_FIELDS = ['address', 'phone', 'gstin', 'gstPercent', 'upi', 'footer', 'fssai', 'taxMode', 'billPrefix', 'printWidth'];

const BRANCH_FIELDS = ['address', 'phone', 'gstin', 'fssai', 'upi', 'billPrefix'];

export default function Settings() {
  const hotel = useSelector((s) => s.data.hotel);
  const raw = useSelector((s) => s.data.hotelRaw);
  const me = useSelector((s) => s.auth.profile);
  const branchId = useSelector((s) => s.data.branchId);
  const branch = useSelector((s) => s.data.branches.find((b) => b.id === s.data.branchId));
  const isOwner = me.role === 'admin' || me.role === 'super';
  // Owner edits the hotel's bill details; a Branch manager edits only their branch's (address, GSTIN…)
  const source = isOwner ? raw : { ...raw, ...(branch || {}) };
  const [f, setF] = useState(source);
  useEffect(() => setF(source), [raw, branch]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [printer, setPrinter] = useState(false);
  const mode = f.taxMode || taxModeOf(f);

  async function save(e) {
    e.preventDefault();
    try {
      const data = Object.fromEntries(BILL_FIELDS.map((k) => [k, f[k] ?? '']));
      data.taxMode = mode;
      data.gstPercent = mode === 'regular' ? Number(f.gstPercent) || 0 : 0;
      data.billPrefix = String(f.billPrefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      if (isOwner && mode === 'regular' && !/^[0-9A-Z]{15}$/i.test(f.gstin || '')) throw new Error('Enter the 15-character GSTIN for a GST bill.');
      if (f.fssai && !/^\d{14}$/.test(f.fssai)) throw new Error('FSSAI number has 14 digits.');
      if (isOwner) await saveHotel(data);
      else await saveBranch(branchId, Object.fromEntries(BRANCH_FIELDS.map((k) => [k, data[k] ?? ''])));
      toast('Settings saved', 'success');
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }

  return (
    <div>
      <PageHead title="Settings" sub={isOwner ? 'Bill details for the hotel. A branch can have its own address, GSTIN, FSSAI and UPI (Branches).' : `Bill details for ${branch?.name || 'your branch'}.`} />
      <div className="grid-2">
        <form className="card form form-2" onSubmit={save}>
          <h3 className="span-2">🧾 Bill details</h3>
          <label className="span-2">Address<textarea rows={2} value={f.address || ''} onChange={set('address')} /></label>
          <label>Phone<input value={f.phone || ''} onChange={set('phone')} /></label>
          {isOwner && <label className="span-2">
            GST registration
            <select value={mode} onChange={(e) => setF({ ...f, taxMode: e.target.value })}>
              <option value="regular">Regular GST – Tax invoice with CGST + SGST</option>
              <option value="composition">Composition scheme – Bill of Supply, no GST on bill</option>
              <option value="none">Not registered – simple bill, no GST</option>
            </select>
          </label>}
          {isOwner && mode === 'regular' && <label>GSTIN<input value={f.gstin || ''} onChange={set('gstin')} maxLength={15} /></label>}
          {isOwner && mode === 'composition' && <label>GSTIN<input value={f.gstin || ''} onChange={set('gstin')} maxLength={15} /></label>}
          {!isOwner && <label>GSTIN <span className="muted small">(blank = hotel GSTIN)</span><input value={f.gstin || ''} onChange={set('gstin')} maxLength={15} /></label>}
          {isOwner && mode === 'regular' && <label>GST % (split half CGST, half SGST)<input type="number" min="0" step="0.5" value={f.gstPercent ?? 5} onChange={set('gstPercent')} /></label>}
          {mode === 'composition' && <p className="muted small span-2">The bill will say “Composition taxable person, not eligible to collect tax on supplies”. Collecting GST from guests is not allowed in this scheme.</p>}
          <label>FSSAI licence no. (14 digits)<input value={f.fssai || ''} onChange={set('fssai')} inputMode="numeric" maxLength={14} /></label>
          <label>Bill number prefix<input value={f.billPrefix || ''} onChange={set('billPrefix')} maxLength={4} placeholder="e.g. SP" /></label>
          <label>UPI ID (shown on bill)<input value={f.upi || ''} onChange={set('upi')} placeholder="name@bank" /></label>
          {isOwner && <label className="span-2">Bill footer<input value={f.footer || ''} onChange={set('footer')} placeholder="Thank you! Visit again 🙏" /></label>}
          {isOwner && <label>
            Default bill paper
            <select value={f.printWidth || '80'} onChange={set('printWidth')}>
              <option value="58">58 mm thermal (2 inch)</option>
              <option value="80">80 mm thermal (3 inch)</option>
              <option value="a4">A4 / normal printer</option>
            </select>
          </label>}
          <div className="span-2 row gap">
            <button className="btn btn-primary">Save</button>
            <button type="button" className="btn" onClick={() => setPrinter(true)}>🖨 Printer on this device</button>
          </div>
          <p className="muted small span-2">Bill numbers run 1, 2, 3… for each financial year (April–March) and can’t be changed or skipped.</p>
        </form>

        <div className="stack">
          <section className="card">
            <h3>🎨 Name, logo & colours</h3>
            <div className="row gap">
              <div className="logo-box" style={{ background: hotel.headerColor }}>
                {hotel.logo ? <img src={hotel.logo} alt="" /> : <span style={{ color: '#fff' }}>{hotel.name.slice(0, 1)}</span>}
              </div>
              <div>
                <b>{hotel.name}</b>
                <div className="row gap-sm small muted">
                  <span className="color-dot" style={{ background: hotel.headerColor }} /> Header
                  <span className="color-dot" style={{ background: hotel.brandColor }} /> Buttons
                </div>
              </div>
            </div>
            <p className="muted small">Managed by your service provider. Contact them to change the name, logo, colours, footer, features or screen access.</p>
          </section>
          <section className="card">
            <h3>🔗 Your app link</h3>
            <code className="url">{appUrl()}</code>
            <p className="muted small">Staff open this link and log in. Table QR codes are on the Tables page.</p>
          </section>
          <section className="card">
            <h3>✨ Features in your plan</h3>
            <ul className="plain-list">
              <li>{hotel.features.staffLogin === 'shared' ? '✅ Shared waiter login' : '✅ Individual waiter logins'}</li>
              {FEATURE_LIST.map((x) => (
                <li key={x.key} className={hotel.features[x.key] ? '' : 'muted'}>
                  {hotel.features[x.key] ? '✅' : '➖'} {x.label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {printer && <PrinterSetup hotel={hotel} onClose={() => setPrinter(false)} />}
    </div>
  );
}
