// Waiter home: rooms shown exactly as laid out by the admin (rows x columns, blanks kept).
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Badge, Empty, PageHead } from '../../components/ui.jsx';
import BillModal from '../../components/BillModal.jsx';
import { can } from '../../billing.js';
import RoomGrid, { unplacedTables, roomTables } from '../../components/RoomGrid.jsx';
import { orderTotal, selectOrdersByTable } from '../../store/selectors.js';
import { rupee, timeAgo } from '../../services/utils.js';
import { useT } from '../../i18n.js';

export default function TableList() {
  const t = useT();
  const tables = useSelector((s) => s.data.tables);
  const roomsRaw = useSelector((s) => s.data.rooms);
  const byTable = useSelector(selectOrdersByTable);
  const role = useSelector((s) => s.auth.profile.role);
  const billing = useSelector((s) => s.data.hotel.features.billing && can(s.data.hotel, s.auth.profile, 'bill'));
  const [roomId, setRoomId] = useState('all');
  const [bill, setBill] = useState(null);
  const navigate = useNavigate();

  const rooms = useMemo(() => [...roomsRaw].sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name)), [roomsRaw]);
  const others = useMemo(
    () => unplacedTables(rooms, tables).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [rooms, tables]
  );
  const free = tables.filter((x) => !byTable[x.id]?.length && x.status !== 'reserved').length;
  const shownRooms = roomId === 'all' ? rooms : rooms.filter((r) => r.id === roomId);

  function Tile({ tb }) {
    const orders = byTable[tb.id] || [];
    const busy = orders.length > 0;
    const total = orders.reduce((s, o) => s + orderTotal(o), 0);
    const ready = orders.some((o) => o.items.some((i) => i.status === 'ready'));
    const problem = orders.some((o) => o.items.some((i) => i.status === 'unavailable' || i.status === 'delayed'));
    const first = Math.min(...orders.map((o) => o.createdAt || Date.now()));
    const status = busy ? 'occupied' : tb.status === 'reserved' ? 'reserved' : 'free';
    return (
      <div className={`table-tile status-${status} ${ready ? 'has-ready' : ''}`}>
        <button className="table-tile-main" onClick={() => navigate(`/waiter/table/${tb.id}`)}>
          <span className="table-name">{tb.name}</span>
          <span className="muted small">{tb.seats} {t('seats')}</span>
          {busy ? (
            <>
              <b>{rupee(total)}</b>
              <span className="small">{timeAgo(first)}</span>
            </>
          ) : (
            <Badge status={status} />
          )}
          {ready && <span className="tile-flag flag-ready">{t('Food ready')}</span>}
          {!ready && problem && <span className="tile-flag flag-warn">{t('Kitchen msg')}</span>}
        </button>
        {busy && billing && (
          <button className="tile-bill" onClick={() => setBill({ table: tb, orders })}>🧾 {t('Bill')}</button>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHead title="Tables" sub={t('{f} free · {b} busy · tap a table to take an order', { f: free, b: tables.length - free })} />

      {rooms.length > 1 && (
        <div className="chips scroll-x">
          <button className={`chip ${roomId === 'all' ? 'on' : ''}`} onClick={() => setRoomId('all')}>{t('All')}</button>
          {rooms.map((r) => {
            const busy = roomTables(r, tables).filter((x) => byTable[x.id]?.length).length;
            return (
              <button key={r.id} className={`chip ${roomId === r.id ? 'on' : ''}`} onClick={() => setRoomId(r.id)}>
                {r.name} {busy > 0 && <span className="chip-count">{busy}</span>}
              </button>
            );
          })}
        </div>
      )}

      {tables.length === 0 ? (
        <Empty icon="🪑" title="No tables yet">
          {['admin', 'manager', 'super'].includes(role) ? <Link to="/admin/tables">+ {t('Tables')} →</Link> : t('Ask the admin to add tables.')}
        </Empty>
      ) : (
        <>
          {shownRooms.map((r) => (
            <section key={r.id} className="room-section">
              {(rooms.length > 1 || roomId === 'all') && <h3 className="room-title">{r.name}</h3>}
              <RoomGrid room={r} tables={tables} renderCell={(tb) => (tb ? <Tile tb={tb} /> : <div className="blank-space" />)} />
            </section>
          ))}
          {roomId === 'all' && others.length > 0 && (
            <section className="room-section">
              {rooms.length > 0 && <h3 className="room-title">{t('Other tables')}</h3>}
              <div className="table-grid">
                {others.map((tb) => <Tile key={tb.id} tb={tb} />)}
              </div>
            </section>
          )}
        </>
      )}
      {bill && <BillModal table={bill.table} orders={bill.orders} onClose={() => setBill(null)} />}
    </div>
  );
}
