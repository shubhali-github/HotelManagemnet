// Customer book: built automatically from the mobile number typed at billing.
// Regulars, total spend, "we miss you" list and one-tap WhatsApp (no paid API needed).
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Empty, Loader, PageHead } from '../../components/ui.jsx';
import { fetchCustomers } from '../../services/api.js';
import { friendlyError, rupee } from '../../services/utils.js';
import { useT } from '../../i18n.js';

const DAY = 86400000;

export default function Customers() {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotel);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState('all');
  const [msg, setMsg] = useState(() => `Namaste {name} 🙏 We miss you at ${hotel.name}! Visit us this week.`);

  useEffect(() => {
    fetchCustomers().then(setList).catch((e) => setError(friendlyError(e)));
  }, []);

  const shown = useMemo(() => {
    if (!list) return [];
    let l = list.filter((c) => `${c.name || ''} ${c.phone}`.toLowerCase().includes(q.toLowerCase()));
    if (view === 'regular') l = l.filter((c) => (c.visits || 0) >= 3).sort((a, b) => b.visits - a.visits);
    if (view === 'top') l = [...l].sort((a, b) => (b.spent || 0) - (a.spent || 0));
    if (view === 'miss') l = l.filter((c) => (c.visits || 0) >= 2 && Date.now() - (c.lastVisit || 0) > 30 * DAY);
    return l;
  }, [list, q, view]);

  const repeat = list ? list.filter((c) => (c.visits || 0) >= 2).length : 0;

  function exportCsv() {
    const rows = [['Name', 'Mobile', 'Visits', 'Spent', 'Last visit'], ...list.map((c) => [c.name, c.phone, c.visits, c.spent, new Date(c.lastVisit).toLocaleDateString('en-IN')])];
    const csv = rows.map((r) => r.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'customers.csv';
    a.click();
  }

  return (
    <div>
      <PageHead title="Customers" sub={t('Made automatically from the mobile number on bills. Ask: “Bill on WhatsApp?”')}>
        {list?.length > 0 && <button className="btn" onClick={exportCsv}>⬇ Excel (CSV)</button>}
      </PageHead>
      {error && <div className="alert alert-error">{error}</div>}
      {!list && !error && <Loader />}
      {list && (
        <>
          <div className="stats">
            <div className="stat stat-accent"><span>{t('Customers')}</span><strong>{list.length}</strong></div>
            <div className="stat"><span>{t('Came again')}</span><strong>{list.length ? Math.round((repeat / list.length) * 100) : 0}%</strong><small>{repeat} {t('repeat customers')}</small></div>
            <div className="stat"><span>{t('Not seen in 30 days')}</span><strong>{list.filter((c) => (c.visits || 0) >= 2 && Date.now() - (c.lastVisit || 0) > 30 * DAY).length}</strong><small>{t('regulars to call back')}</small></div>
          </div>
          <div className="toolbar">
            <input className="search" placeholder={t('Search name or mobile…')} value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="seg">
              {[['all', 'All'], ['regular', 'Regulars'], ['top', 'Top spenders'], ['miss', 'We miss you']].map(([k, l]) => (
                <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{t(l)}</button>
              ))}
            </div>
          </div>
          {view === 'miss' && (
            <label className="block-label">
              {t('WhatsApp message ({name} = customer name)')}
              <input value={msg} onChange={(e) => setMsg(e.target.value)} />
            </label>
          )}
          {shown.length === 0 ? (
            <Empty icon="⭐" title="No customers here yet">{t('Type the customer’s mobile number on the bill to start.')}</Empty>
          ) : (
            <div className="card table-wrap">
              <table className="table">
                <thead><tr><th>{t('Name')}</th><th>{t('Mobile')}</th><th>{t('Visits')}</th><th>{t('Spent')}</th><th>{t('Avg bill')}</th><th>{t('Last visit')}</th><th /></tr></thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.phone}>
                      <td><b>{c.name || '—'}</b>{(c.visits || 0) >= 5 && ' ⭐'}</td>
                      <td>{c.phone}</td>
                      <td>{c.visits || 0}</td>
                      <td>{rupee(c.spent || 0)}</td>
                      <td>{rupee(Math.round((c.spent || 0) / Math.max(1, c.visits || 1)))}</td>
                      <td className="small">{c.lastVisit ? `${Math.floor((Date.now() - c.lastVisit) / DAY)} ${t('days ago')}` : '—'}</td>
                      <td>
                        <a className="btn btn-sm btn-wa" target="_blank" rel="noreferrer"
                          href={`https://wa.me/91${c.phone}?text=${encodeURIComponent(msg.replace('{name}', c.name || ''))}`}>📲</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
