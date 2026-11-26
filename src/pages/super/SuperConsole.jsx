// Super admin: the software owner. Sets up the hotel (one hotel per app): name, logo, colours, footer,
// features, screens, billing rules, branch rules (who manages branches, bill number series) and the owner login.
import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Empty, Modal, Switch } from '../../components/ui.jsx';
import { addHotelAdmin, createHotel, fetchHotelPrivate, PRIVATE_FIELDS, SUPER_FIELDS, updateHotel } from '../../services/api.js';
import { restartAfterHotelCreated } from '../../services/sync.js';
import { DEFAULT_PERMS, PERM_ROLES, perms } from '../../billing.js';
import { DEFAULT_FEATURES, DEFAULT_HOTEL } from '../../store/slices.js';
import { appUrl } from '../../tenant.js';
import { compressImage, fmtDate, friendlyError, todayISO } from '../../services/utils.js';
import { ALL_SCREEN_KEYS, ROLES, SCREENS, defaultScreens, effectiveScreens } from '../../screens.js';
import { toast } from '../../store/index.js';

export const FEATURE_LIST = [
  { key: 'leave', icon: '🗓️', label: 'Leave management', hint: 'Leave requests, approvals and calendar' },
  { key: 'qrOrdering', icon: '📱', label: 'QR table ordering', hint: 'Guests scan the table QR and order; waiter confirms' },
  { key: 'billing', icon: '🧾', label: 'Billing', hint: 'Bill, payment and close table' },
  { key: 'reports', icon: '📊', label: 'Orders & sales reports', hint: 'Order history, payments, waiter-wise sales, Excel' },
  { key: 'availability', icon: '✅', label: 'Availability / stock switches', hint: 'Mark Paneer, Mushroom etc. not available' },
  { key: 'crm', icon: '⭐', label: 'Customers & WhatsApp bill', hint: 'Customer mobile on bill, visit history, WhatsApp e-bill, “we miss you” list' },
  { key: 'inventory', icon: '📦', label: 'Inventory', hint: 'Raw material stock: stock in, used, wasted, low-stock alerts, purchase history' },
];

function daysLeft(validTill) {
  if (!validTill) return null;
  return Math.ceil((new Date(validTill) - new Date(todayISO())) / 86400000);
}

/**
 * Super admin page (route /super): THE hotel's name, logo, colours, features, screens, billing rules,
 * branch rules and owner login. First run: create the hotel.
 */
export default function SuperConsole() {
  const hotel = useSelector((s) => s.data.hotelRaw);
  const exists = useSelector((s) => s.data.hotelExists);
  const branches = useSelector((s) => s.data.branches);
  const me = useSelector((s) => s.auth.profile);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);

  async function open() {
    setBusy(true);
    try {
      if (!exists) {
        setEdit({ ...DEFAULT_HOTEL, name: '', perms: { ...DEFAULT_PERMS }, isNew: true, admin: { name: '', loginId: '', password: '' }, firstBranch: { name: 'Main branch', code: '' }, validTill: '' });
      } else {
        const priv = await fetchHotelPrivate();
        const f = { ...DEFAULT_FEATURES, ...(hotel.features || {}) };
        setEdit({ ...DEFAULT_HOTEL, ...hotel, ...priv, features: f, screens: effectiveScreens(hotel), perms: perms(hotel) });
      }
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
    setBusy(false);
  }

  const d = daysLeft(hotel.validTill);
  return (
    <div>
      <div className="page-head">
        <div>
          <h2>👑 Super admin</h2>
          <div className="muted">Signed in as {me.name}. You set this hotel’s name, logo, colours, features, screens, branches and the owner login.</div>
        </div>
      </div>
      {!exists ? (
        <div className="card super-empty">
          <h3>Set up the hotel</h3>
          <p className="muted">Enter the hotel name, logo and colours, create the owner (admin) login and the first branch.</p>
          <button className="btn btn-primary btn-lg" onClick={open} disabled={busy}>+ Create hotel</button>
        </div>
      ) : (
        <div className="card hotel-card">
          <div className="row gap">
            <div className="hotel-logo" style={{ background: hotel.headerColor }}>{hotel.logo ? <img src={hotel.logo} alt="" /> : hotel.name.slice(0, 1)}</div>
            <div className="grow">
              <h3 className="m0">{hotel.name}</h3>
              <div className="muted small">{branches.length} {branches.length === 1 ? 'branch' : 'branches'} (max {hotel.maxBranches || 1}) · {hotel.branchMode === 'managers' ? 'Branch managers allowed' : 'Owner manages all branches'} · {hotel.billSeries === 'branch' ? 'Bill numbers per branch' : 'One bill number series'}</div>
              <div className="row gap-sm wrap" style={{ marginTop: 6 }}>
                <Badge status={hotel.active === false ? 'rejected' : 'ready'}>{hotel.active === false ? 'Paused' : 'Active'}</Badge>
                {d !== null && <span className={`pill ${d <= 15 ? 'pill-warn' : ''}`}>Valid till {fmtDate(hotel.validTill)}{d <= 15 ? ` · ${d} days left` : ''}</span>}
                {FEATURE_LIST.filter((x) => hotel.features?.[x.key]).map((x) => <span key={x.key} className="pill">{x.icon} {x.label}</span>)}
              </div>
            </div>
            <button className="btn btn-primary" onClick={open} disabled={busy}>⚙ Hotel settings</button>
          </div>
        </div>
      )}
      {edit && <HotelForm initial={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function HotelForm({ initial, onClose }) {
  const isNew = !!initial.isNew;
  const [f, setF] = useState({ ...initial, screens: initial.screens || defaultScreens() });
  const [tab, setTab] = useState('basic');
  const [busy, setBusy] = useState(false);
  const [extraAdmin, setExtraAdmin] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setFeature = (k, v) => setF({ ...f, features: { ...f.features, [k]: v } });

  async function pickLogo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setF({ ...f, logo: await compressImage(file, 256, 0.92, 'image/png') });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function slugify(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  }

  async function save(e) {
    e?.preventDefault();
    setBusy(true);
    try {
      const data = {};
      for (const k of [...SUPER_FIELDS, 'address', 'phone', 'gstin', 'gstPercent', 'upi', 'footer', 'fssai', 'taxMode']) if (f[k] !== undefined) data[k] = f[k];
      data.gstPercent = Number(f.gstPercent) || 0;
      data.active = f.active !== false;
      data.screensKnown = ALL_SCREEN_KEYS;
      data.perms = { ...DEFAULT_PERMS, ...(f.perms || {}), maxDiscountPct: Math.max(0, Math.min(100, Number(f.perms?.maxDiscountPct) || 0)) };
      const priv = Object.fromEntries(PRIVATE_FIELDS.map((k) => [k, f[k] ?? '']));
      data.branchMode = f.branchMode === 'managers' ? 'managers' : 'owner';
      data.billSeries = f.billSeries === 'branch' ? 'branch' : 'single';
      data.maxBranches = Math.max(1, Math.min(50, Number(f.maxBranches) || 1));
      if (isNew) {
        if (!f.admin.loginId || (f.admin.password || '').length < 6) throw new Error('Set the owner (admin) Login ID and a password (min 6 characters).');
        await createHotel({ ...data, priv, firstBranch: f.firstBranch, admin: { ...f.admin, name: f.admin.name || f.ownerName || 'Owner' } });
        restartAfterHotelCreated();
        toast(`${f.name} created · owner login: ${f.admin.loginId}`, 'success', 8000);
      } else {
        await updateHotel(data, priv);
        toast('Hotel saved', 'success');
      }
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error', 7000);
      setBusy(false);
    }
  }

  async function saveExtraAdmin() {
    try {
      await addHotelAdmin(extraAdmin);
      toast(`Admin login “${extraAdmin.loginId}” added`, 'success');
      setExtraAdmin(null);
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }

  const tabs = [
    ['basic', 'Basic'],
    ['brand', 'Branding'],
    ['features', 'Features'],
    ['screens', 'Screen access'],
    ['perms', 'Billing rules'],
    ['branches', 'Branches'],
    ['account', 'Account'],
  ];

  return (
    <Modal
      wide
      title={isNew ? 'Create hotel' : `${initial.name} · settings`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : isNew ? 'Create hotel' : 'Save'}</button>
        </>
      }
    >
      <div className="seg seg-full tabs-scroll" style={{ marginBottom: 14 }}>
        {tabs.map(([k, l]) => (
          <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'basic' && (
        <div className="form form-2">
          <label className="span-2">Hotel / restaurant name
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          </label>
          <label>Phone<input value={f.phone || ''} onChange={set('phone')} /></label>
          <label className="span-2">Address<textarea rows={2} value={f.address || ''} onChange={set('address')} /></label>
          <label>GSTIN<input value={f.gstin || ''} onChange={set('gstin')} /></label>
          <label>GST % on bill<input type="number" min="0" step="0.5" value={f.gstPercent ?? 5} onChange={set('gstPercent')} /></label>
          <label>UPI ID (on bill)<input value={f.upi || ''} onChange={set('upi')} /></label>
          <label>Bill footer<input value={f.footer || ''} onChange={set('footer')} placeholder="Thank you! Visit again 🙏" /></label>
          {isNew && (
            <div className="span-2 card inset">
              <h3>Owner (admin) login</h3>
              <p className="muted small">The owner logs in with this at {appUrl()} and manages every branch, staff, menu and tables.</p>
              <div className="form form-2">
                <label>Owner / admin name<input value={f.admin.name} onChange={(e) => setF({ ...f, admin: { ...f.admin, name: e.target.value } })} /></label>
                <label>Login ID<input value={f.admin.loginId} onChange={(e) => setF({ ...f, admin: { ...f.admin, loginId: e.target.value } })} autoCapitalize="none" /></label>
                <label className="span-2">Password (min 6)<input type="text" value={f.admin.password} onChange={(e) => setF({ ...f, admin: { ...f.admin, password: e.target.value } })} /></label>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'brand' && (
        <div className="brand-edit">
          <div className="form">
            <div className="label">Logo</div>
            <div className="row gap">
              <div className="logo-box">{f.logo ? <img src={f.logo} alt="" /> : <span>No logo</span>}</div>
              <label className="btn btn-sm">📷 Upload logo<input type="file" accept="image/*" hidden onChange={pickLogo} /></label>
              {f.logo && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setF({ ...f, logo: '' })}>Remove</button>}
            </div>
            <label>Header / sidebar colour
              <div className="row gap"><input type="color" value={f.headerColor} onChange={set('headerColor')} className="color" /><input value={f.headerColor} onChange={set('headerColor')} /></div>
            </label>
            <label>Button / highlight colour
              <div className="row gap"><input type="color" value={f.brandColor} onChange={set('brandColor')} className="color" /><input value={f.brandColor} onChange={set('brandColor')} /></div>
            </label>
            <label>Page background colour
              <div className="row gap"><input type="color" value={f.bgColor || '#faf7f2'} onChange={set('bgColor')} className="color" /><input value={f.bgColor || ''} onChange={set('bgColor')} /></div>
            </label>
            <label>Footer text (shown at the bottom of every screen)
              <input value={f.footerText || ''} onChange={set('footerText')} placeholder="© Hotel Saoji Palace · Pure taste since 1998 · 98xxxxxx" />
            </label>
            <label>Footer colour
              <div className="row gap"><input type="color" value={f.footerColor || f.headerColor} onChange={set('footerColor')} className="color" /><input value={f.footerColor || ''} onChange={set('footerColor')} /></div>
            </label>
            <div className="chips">
              {[['#1c1917', '#ea580c', '#faf7f2'], ['#0f172a', '#2563eb', '#f1f5f9'], ['#14532d', '#16a34a', '#f0fdf4'], ['#4a044e', '#c026d3', '#fdf4ff'], ['#7f1d1d', '#f59e0b', '#fffbeb'], ['#134e4a', '#0d9488', '#f0fdfa']].map(([h, b, bg]) => (
                <button type="button" key={h} className="swatch" style={{ background: `linear-gradient(135deg, ${h} 50%, ${b} 50%)` }} onClick={() => setF({ ...f, headerColor: h, brandColor: b, bgColor: bg, footerColor: h })} />
              ))}
            </div>
          </div>
          <div className="brand-preview">
            <div className="label">Preview</div>
            <div className="pv">
              <div className="pv-side" style={{ background: f.headerColor }}>
                <div className="pv-brand">
                  {f.logo ? <img src={f.logo} alt="" /> : <div className="hotel-initial" style={{ background: f.brandColor }}>{(f.name || 'H').slice(0, 1)}</div>}
                  <span>{f.name || 'Hotel name'}</span>
                </div>
                <div className="pv-link" style={{ background: f.brandColor }}>📊 Dashboard</div>
                <div className="pv-link">🪑 Take Order</div>
                <div className="pv-link">👨‍🍳 Kitchen</div>
              </div>
              <div className="pv-main" style={{ background: f.bgColor }}>
                <div className="pv-btn" style={{ background: f.brandColor }}>+ New order</div>
                <div className="pv-card" />
                <div className="pv-card" />
                {f.footerText && <div className="pv-foot" style={{ background: f.footerColor || f.headerColor }}>{f.footerText}</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'features' && (
        <div className="feature-list">
          <div className="feature-row">
            <div className="grow">
              <b>🧑‍🍳 Waiter login</b>
              <div className="muted small">Individual: every waiter has own login. Shared: one waiter login on all phones; waiter picks their name before sending an order.</div>
            </div>
            <div className="seg">
              <button type="button" className={f.features.staffLogin !== 'shared' ? 'on' : ''} onClick={() => setFeature('staffLogin', 'individual')}>Individual</button>
              <button type="button" className={f.features.staffLogin === 'shared' ? 'on' : ''} onClick={() => setFeature('staffLogin', 'shared')}>Shared</button>
            </div>
          </div>
          {FEATURE_LIST.map((x) => (
            <div key={x.key} className="feature-row">
              <div className="grow">
                <b>{x.icon} {x.label}</b>
                <div className="muted small">{x.hint}</div>
              </div>
              <Switch checked={!!f.features[x.key]} onChange={(v) => setFeature(x.key, v)} />
            </div>
          ))}
          <p className="muted small">Always included: Dashboard, Take order, Kitchen screen, Menu, Tables, Staff.</p>
        </div>
      )}

      {tab === 'screens' && (
        <div>
          <p className="muted small" style={{ marginTop: 0 }}>
            Tick which screens each role can open. Screens of a feature that is switched off (Features tab) are hidden for everyone.
          </p>
          <div className="table-wrap card inset" style={{ padding: 0 }}>
            <table className="table screen-matrix">
              <thead>
                <tr>
                  <th>Screen</th>
                  {ROLES.map((r) => <th key={r.key} className="center-col">{r.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {SCREENS.map((s) => {
                  const off = s.feature && !f.features[s.feature];
                  return (
                    <tr key={s.key} className={off ? 'is-off' : ''}>
                      <td>
                        {s.icon} {s.label}
                        {off && <span className="muted small"> · feature off</span>}
                      </td>
                      {ROLES.map((r) => (
                        <td key={r.key} className="center-col">
                          {s.allowed.includes(r.key) ? (
                            <input
                              type="checkbox"
                              className="big-check"
                              disabled={off}
                              checked={(f.screens[r.key] || []).includes(s.key)}
                              onChange={(e) => {
                                const list = new Set(f.screens[r.key] || []);
                                e.target.checked ? list.add(s.key) : list.delete(s.key);
                                setF({ ...f, screens: { ...f.screens, [r.key]: SCREENS.map((x) => x.key).filter((k) => list.has(k)) } });
                              }}
                            />
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row gap" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => setF({ ...f, screens: defaultScreens() })}>Reset to default</button>
            <span className="muted small">App link: <code>{appUrl()}</code></span>
          </div>
        </div>
      )}

      {tab === 'perms' && (
        <div className="feature-list">
          <p className="muted small">
            Who may do the risky billing actions. Admin can always do everything. Every cancel, discount, bill change, reprint and void is saved
            with the person’s name in “Activity &amp; leakage”. Tip: give the cashier an individual “Biller” login – a shared login hides who did what.
          </p>
          <table className="table matrix">
            <thead>
              <tr><th>Action</th>{PERM_ROLES.map((r) => <th key={r} className="center-col cap">{r}</th>)}</tr>
            </thead>
            <tbody>
              {[
                ['billRoles', 'Make bill, print, take payment'],
                ['editRoles', 'Reduce / remove items on the bill'],
                ['cancelCookedRoles', 'Cancel items after the kitchen started'],
                ['discountRoles', 'Give discount'],
              ].map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  {PERM_ROLES.map((r) => (
                    <td key={r} className="center-col">
                      <input
                        type="checkbox"
                        checked={(f.perms?.[k] || []).includes(r)}
                        onChange={(e) => {
                          const list = new Set(f.perms?.[k] || []);
                          e.target.checked ? list.add(r) : list.delete(r);
                          setF({ ...f, perms: { ...f.perms, [k]: ['admin', ...PERM_ROLES.filter((x) => list.has(x))] } });
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="feature-row">
            <div className="grow">
              <b>Biggest discount without admin</b>
              <div className="muted small">Billers / waiters cannot give more than this % of the bill. The database also blocks it.</div>
            </div>
            <label className="inline"><input type="number" min="0" max="100" style={{ width: 80 }} value={f.perms?.maxDiscountPct ?? 10} onChange={(e) => setF({ ...f, perms: { ...f.perms, maxDiscountPct: e.target.value } })} /> %</label>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setF({ ...f, perms: { ...DEFAULT_PERMS } })}>Reset to default</button>
        </div>
      )}

      {tab === 'branches' && (
        <div className="feature-list">
          <div className="feature-row">
            <div className="grow">
              <b>How many branches</b>
              <div className="muted small">The owner can add branches up to this number (Branches screen). Each branch has its own menu, tables, orders and bills.</div>
            </div>
            <input type="number" min="1" max="50" style={{ width: 80 }} value={f.maxBranches ?? 1} onChange={set('maxBranches')} />
          </div>
          <div className="feature-row column">
            <b>Who manages a branch</b>
            <div className="seg seg-full">
              {[['owner', 'Only the owner (admin)'], ['managers', 'Owner + Branch Managers']].map(([k, l]) => (
                <button key={k} type="button" className={(f.branchMode || 'owner') === k ? 'on' : ''} onClick={() => setF({ ...f, branchMode: k })}>{l}</button>
              ))}
            </div>
            <div className="muted small">
              {(f.branchMode || 'owner') === 'owner'
                ? 'The owner switches between branches and manages all of them. Staff work in one branch.'
                : 'The owner can create a “Branch Manager” login for a branch. A manager manages only their own branch: menu, tables, staff, leaves, bills and reports.'}
            </div>
          </div>
          <div className="feature-row column">
            <b>Bill numbers</b>
            <div className="seg seg-full">
              {[['single', 'One series for the hotel'], ['branch', 'Separate series per branch']].map(([k, l]) => (
                <button key={k} type="button" className={(f.billSeries || 'single') === k ? 'on' : ''} onClick={() => setF({ ...f, billSeries: k })}>{l}</button>
              ))}
            </div>
            <div className="muted small">
              {(f.billSeries || 'single') === 'single'
                ? 'All branches share one running number: SP/26-27/1, 2, 3… (prefix from Settings).'
                : 'Each branch counts on its own with its own prefix: RMT/26-27/1 and NGP/26-27/1. Use this when branches have different GSTINs.'}
              {' '}Change this only before billing starts, or at the start of a financial year.
            </div>
          </div>
          {isNew && (
            <div className="form form-2">
              <label>First branch name<input value={f.firstBranch?.name || ''} onChange={(e) => setF({ ...f, firstBranch: { ...f.firstBranch, name: e.target.value } })} placeholder="Main branch" /></label>
            </div>
          )}
        </div>
      )}

      {tab === 'account' && (
        <div className="form form-2">
          <div className="span-2 feature-row">
            <div className="grow">
              <b>Hotel active</b>
              <div className="muted small">Switch off to pause the hotel (e.g. payment pending). Staff see “Service paused”; data is kept.</div>
            </div>
            <Switch checked={f.active !== false} onChange={(v) => setF({ ...f, active: v })} />
          </div>
          <label>Valid till (renewal date)<input type="date" value={f.validTill || ''} onChange={set('validTill')} /></label>
          <label>Plan / price note<input value={f.plan || ''} onChange={set('plan')} placeholder="₹4,999/year" /></label>
          <label>Owner name<input value={f.ownerName || ''} onChange={set('ownerName')} /></label>
          <label>Owner mobile<input value={f.ownerPhone || ''} onChange={set('ownerPhone')} /></label>
          <label className="span-2">Notes<textarea rows={2} value={f.notes || ''} onChange={set('notes')} /></label>
          {!isNew && (
            <div className="span-2 card inset">
              <div className="row between">
                <div>
                  <b>Add another owner (admin) login</b>
                  <div className="muted small">Sees and manages every branch. For one branch only, the owner adds a Branch Manager in Staff.</div>
                </div>
                {!extraAdmin && <button type="button" className="btn btn-sm" onClick={() => setExtraAdmin({ name: '', loginId: '', password: '' })}>+ Admin login</button>}
              </div>
              {extraAdmin && (
                <div className="form form-2" style={{ marginTop: 10 }}>
                  <label>Name<input value={extraAdmin.name} onChange={(e) => setExtraAdmin({ ...extraAdmin, name: e.target.value })} /></label>
                  <label>Login ID<input value={extraAdmin.loginId} onChange={(e) => setExtraAdmin({ ...extraAdmin, loginId: e.target.value })} autoCapitalize="none" /></label>
                  <label>Password<input value={extraAdmin.password} onChange={(e) => setExtraAdmin({ ...extraAdmin, password: e.target.value })} /></label>
                  <div className="row gap" style={{ alignSelf: 'end' }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={saveExtraAdmin}>Create</button>
                    <button type="button" className="btn btn-sm" onClick={() => setExtraAdmin(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
