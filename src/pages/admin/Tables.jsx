// Admin: rooms (AC Hall, Garden…) laid out as rows x columns.
// Each cell can hold a table with any name, or stay blank (no table there).
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import QRCode from 'qrcode';
import { tableQrUrl } from '../../tenant.js';
import { Badge, Empty, Modal, PageHead } from '../../components/ui.jsx';
import RoomGrid, { roomTables, unplacedTables } from '../../components/RoomGrid.jsx';
import { deleteRoom, deleteTable, fillRoom, saveRoom, saveTable } from '../../services/api.js';
import { friendlyError } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT } from '../../i18n.js';

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

export default function Tables() {
  const t = useT();
  const tables = useSelector((s) => s.data.tables);
  const roomsRaw = useSelector((s) => s.data.rooms);
  const rooms = useMemo(() => [...roomsRaw].sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name)), [roomsRaw]);
  const hotel = useSelector((s) => s.data.hotel);
  const [roomId, setRoomId] = useState(null);
  const [editTable, setEditTable] = useState(null);
  const [editRoom, setEditRoom] = useState(null);
  const [qr, setQr] = useState(false);

  const room = rooms.find((r) => r.id === roomId) || rooms[0];
  const unplaced = useMemo(() => unplacedTables(rooms, tables).sort(byName), [rooms, tables]);
  const seats = tables.reduce((s, x) => s + (Number(x.seats) || 0), 0);

  // Next free auto name, e.g. T8
  function nextName(prefix) {
    const used = new Set(tables.map((x) => x.name.toUpperCase()));
    let n = 1;
    while (used.has(`${prefix}${n}`.toUpperCase())) n++;
    return `${prefix}${n}`;
  }
  const prefixOf = (r) => (r?.prefix || r?.name?.[0] || 'T').toUpperCase();

  async function fillEmpty() {
    const inRoom = roomTables(room, tables);
    const taken = new Set(inRoom.map((x) => `${x.row}-${x.col}`));
    const used = new Set(tables.map((x) => x.name.toUpperCase()));
    const cells = [];
    let n = 1;
    for (let row = 0; row < room.rows; row++)
      for (let col = 0; col < room.cols; col++) {
        if (taken.has(`${row}-${col}`)) continue;
        while (used.has(`${prefixOf(room)}${n}`)) n++;
        const name = `${prefixOf(room)}${n}`;
        used.add(name);
        cells.push({ row, col, name });
      }
    if (!cells.length) return toast('No empty cells', 'info');
    if (!confirm(`Add ${cells.length} table(s) in all empty cells of ${room.name}? You can blank any of them later.`)) return;
    await fillRoom(room, cells).catch((e) => toast(friendlyError(e), 'error'));
  }

  async function setRowLabel(row, value) {
    const labels = Array.from({ length: room.rows }, (_, i) => (room.rowLabels || [])[i] || '');
    labels[row] = value;
    await saveRoom(room.id, { rowLabels: labels }).catch((e) => toast(friendlyError(e), 'error'));
  }

  return (
    <div>
      <PageHead title="Tables" sub={`${rooms.length} room(s) · ${tables.length} tables · ${seats} seats`}>
        {hotel.features.qrOrdering && tables.length > 0 && <button className="btn" onClick={() => setQr(true)}>📱 Print table QR codes</button>}
        <button className="btn btn-primary" onClick={() => setEditRoom({ name: '', rows: 3, cols: 4, prefix: '', rowLabels: [], sort: rooms.length + 1 })}>
          {t('+ Add room')}
        </button>
      </PageHead>

      {rooms.length === 0 ? (
        <Empty icon="🏠" title="No rooms yet">
          Add a room (e.g. AC Hall, Family, Garden), set its rows and columns, then put tables in the cells. Leave cells blank where there is no table.
        </Empty>
      ) : (
        <>
          <div className="chips scroll-x">
            {rooms.map((r) => (
              <button key={r.id} className={`chip ${room?.id === r.id ? 'on' : ''}`} onClick={() => setRoomId(r.id)}>
                {r.name} <span className="chip-count">{roomTables(r, tables).length}</span>
              </button>
            ))}
          </div>

          {room && (
            <section className="card">
              <div className="card-head">
                <div>
                  <h3 style={{ margin: 0 }}>{room.name}</h3>
                  <span className="muted small">
                    {room.rows} rows × {room.cols} columns · tap a blank cell to add a table, tap a table to edit or blank it
                  </span>
                </div>
                <div className="row gap-sm wrap">
                  <button className="btn btn-sm" onClick={fillEmpty}>Fill empty cells</button>
                  <button className="btn btn-sm" onClick={() => setEditRoom({ ...room })}>⚙ Room settings</button>
                </div>
              </div>
              <RoomGrid
                room={room}
                tables={tables}
                editable
                onRowLabel={setRowLabel}
                renderCell={(tb, row, col) =>
                  tb ? (
                    <button className={`table-tile cell-tile status-${tb.status || 'free'}`} onClick={() => setEditTable({ ...tb })}>
                      <span className="table-name">{tb.name}</span>
                      <span className="muted small">{tb.seats} {t('seats')}</span>
                    </button>
                  ) : (
                    <button
                      className="blank-cell"
                      title="Add a table here"
                      onClick={() => setEditTable({ name: nextName(prefixOf(room)), seats: 4, roomId: room.id, row, col, area: room.name })}
                    >
                      +
                    </button>
                  )
                }
              />
            </section>
          )}
        </>
      )}

      {unplaced.length > 0 && (
        <section className="card">
          <h3>Not placed in a room</h3>
          <p className="muted small">Tap a table to choose its room, row and column.</p>
          <div className="table-grid">
            {unplaced.map((tb) => (
              <button key={tb.id} className={`table-tile status-${tb.status || 'free'}`} onClick={() => setEditTable({ ...tb })}>
                <span className="table-name">{tb.name}</span>
                <span className="muted small">{tb.seats} {t('seats')}{tb.area ? ` · ${tb.area}` : ''}</span>
                <Badge status={tb.status || 'free'} />
              </button>
            ))}
          </div>
        </section>
      )}

      {!hotel.features.qrOrdering && (
        <p className="muted small" style={{ marginTop: 16 }}>📱 QR table ordering is not active in your plan. Contact your service provider to enable it.</p>
      )}
      {editTable && <TableForm initial={editTable} rooms={rooms} tables={tables} onClose={() => setEditTable(null)} />}
      {editRoom && <RoomForm initial={editRoom} tables={tables} onClose={() => setEditRoom(null)} onSaved={(id) => id && setRoomId(id)} />}
      {qr && <QrSheet tables={[...tables].sort(byName)} hotel={hotel} onClose={() => setQr(false)} />}
    </div>
  );
}

function RoomForm({ initial, tables, onClose, onSaved }) {
  const [f, setF] = useState(initial);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const rows = Math.max(1, Math.min(20, Number(f.rows) || 1));
  const cols = Math.max(1, Math.min(12, Number(f.cols) || 1));
  const outside = initial.id ? tables.filter((x) => x.roomId === initial.id && (x.row >= rows || x.col >= cols)).length : 0;

  async function save(e) {
    e.preventDefault();
    try {
      const data = {
        name: f.name.trim(),
        rows,
        cols,
        prefix: (f.prefix || '').trim().toUpperCase(),
        rowLabels: Array.from({ length: rows }, (_, i) => (f.rowLabels || [])[i] || ''),
        sort: Number(f.sort) || 0,
      };
      if (outside && !confirm(`${outside} table(s) are outside the new size and will move to "Not placed". Continue?`)) return;
      const ref = await saveRoom(initial.id, data);
      onSaved?.(ref?.id);
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }
  async function remove() {
    if (!confirm(`Delete room "${initial.name}"? Its tables are kept and move to "Not placed".`)) return;
    await deleteRoom(initial.id, tables).catch((e) => toast(friendlyError(e), 'error'));
    onClose();
  }

  return (
    <Modal
      title={initial.id ? `Room · ${initial.name}` : 'Add room'}
      onClose={onClose}
      footer={
        <>
          {initial.id && <button className="btn btn-danger-soft mr-auto" onClick={remove}>Delete room</button>}
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" form="room-form">Save</button>
        </>
      }
    >
      <form id="room-form" className="form form-2" onSubmit={save}>
        <label className="span-2">Room / area name<input value={f.name} onChange={set('name')} placeholder="AC Hall, Family, Garden, Rooftop…" required /></label>
        <label>Rows<input type="number" min="1" max="20" value={f.rows} onChange={set('rows')} /></label>
        <label>Columns<input type="number" min="1" max="12" value={f.cols} onChange={set('cols')} /></label>
        <label>Table name prefix<input value={f.prefix || ''} onChange={set('prefix')} placeholder={`e.g. ${(f.name || 'T')[0].toUpperCase()} → ${(f.name || 'T')[0].toUpperCase()}1, ${(f.name || 'T')[0].toUpperCase()}2…`} maxLength={4} /></label>
        <label>Display order<input type="number" value={f.sort} onChange={set('sort')} /></label>
        <div className="span-2">
          <div className="label">Row labels (optional)</div>
          <div className="row-labels-edit">
            {Array.from({ length: rows }).map((_, i) => (
              <input
                key={i}
                value={(f.rowLabels || [])[i] || ''}
                placeholder={`Row ${i + 1} — e.g. Window side`}
                onChange={(e) => {
                  const rl = Array.from({ length: rows }, (__, j) => (f.rowLabels || [])[j] || '');
                  rl[i] = e.target.value;
                  setF({ ...f, rowLabels: rl });
                }}
              />
            ))}
          </div>
        </div>
        <div className="span-2 mini-preview" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: rows * cols }).map((_, i) => <span key={i} />)}
        </div>
        {outside > 0 && <div className="span-2 alert alert-warn small">{outside} table(s) are outside this size.</div>}
      </form>
    </Modal>
  );
}

function TableForm({ initial, rooms, tables, onClose }) {
  const [f, setF] = useState({ ...initial, roomId: initial.roomId || '', row: initial.row ?? '', col: initial.col ?? '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const room = rooms.find((r) => r.id === f.roomId);

  async function save(e) {
    e.preventDefault();
    try {
      const row = f.roomId ? Number(f.row) : null;
      const col = f.roomId ? Number(f.col) : null;
      if (room && (row < 0 || row >= room.rows || col < 0 || col >= room.cols)) throw new Error(`Row must be 1–${room.rows} and column 1–${room.cols}`);
      const clash = room && tables.find((x) => x.id !== f.id && x.roomId === room.id && x.row === row && x.col === col);
      if (clash) throw new Error(`Cell already has table ${clash.name}. Blank it first.`);
      const dup = tables.find((x) => x.id !== f.id && x.name.trim().toLowerCase() === f.name.trim().toLowerCase());
      if (dup) throw new Error(`A table named ${dup.name} already exists`);
      const data = { name: f.name.trim(), seats: Number(f.seats) || 0, roomId: f.roomId || '', area: room?.name || '', row, col };
      if (f.id && f.status) data.status = f.status;
      await saveTable(f.id, data);
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }

  return (
    <Modal
      title={f.id ? `Table ${initial.name}` : 'Add table'}
      onClose={onClose}
      footer={
        <>
          {f.id && (
            <button className="btn btn-danger-soft mr-auto" onClick={() => confirm(`Remove table ${initial.name}? The cell becomes blank.`) && deleteTable(f.id).then(onClose)}>
              Make cell blank (delete)
            </button>
          )}
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" form="table-form">Save</button>
        </>
      }
    >
      <form id="table-form" className="form form-2" onSubmit={save}>
        <label>Table name / number<input value={f.name} onChange={set('name')} placeholder="T1, Cabin 2, VIP…" required /></label>
        <label>Seats<input type="number" min="1" value={f.seats} onChange={set('seats')} /></label>
        <label className="span-2">
          Room
          <select value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value, row: 0, col: 0 })}>
            <option value="">— Not placed —</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        {room && (
          <>
            <label>
              Row
              <select value={f.row} onChange={(e) => setF({ ...f, row: Number(e.target.value) })}>
                {Array.from({ length: room.rows }).map((_, i) => (
                  <option key={i} value={i}>{i + 1}{room.rowLabels?.[i] ? ` · ${room.rowLabels[i]}` : ''}</option>
                ))}
              </select>
            </label>
            <label>
              Column
              <select value={f.col} onChange={(e) => setF({ ...f, col: Number(e.target.value) })}>
                {Array.from({ length: room.cols }).map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
              </select>
            </label>
          </>
        )}
        {f.id && (
          <label className="span-2">
            Status
            <select value={f.status || 'free'} onChange={set('status')}>
              <option value="free">Free</option>
              <option value="occupied">Occupied</option>
              <option value="reserved">Reserved</option>
            </select>
          </label>
        )}
      </form>
    </Modal>
  );
}

/** Printable QR cards, one per table. Guests scan to open the menu and order. */
function QrSheet({ tables, hotel, onClose }) {
  const [codes, setCodes] = useState({});
  const key = tables.map((x) => x.id).join(',');
  useEffect(() => {
    let alive = true;
    Promise.all(tables.map(async (tb) => [tb.id, await QRCode.toDataURL(tableQrUrl(hotel, tb.id), { width: 360, margin: 1, errorCorrectionLevel: 'M' })])).then(
      (pairs) => alive && setCodes(Object.fromEntries(pairs))
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hotel.id]);
  return (
    <Modal
      wide
      title="Table QR codes"
      onClose={onClose}
      footer={
        <>
          <span className="muted small mr-auto">Print, cut and stick on each table. Each QR opens the menu for that table.</span>
          <button className="btn btn-primary" onClick={() => window.print()}>🖨 Print</button>
        </>
      }
    >
      <div className="qr-sheet print-sheet">
        {tables.map((tb) => (
          <div key={tb.id} className="qr-card" style={{ borderColor: hotel.brandColor }}>
            <div className="qr-card-head" style={{ background: hotel.headerColor }}>
              {hotel.logo && <img src={hotel.logo} alt="" />}
              <span>{hotel.name}</span>
            </div>
            <div className="qr-table">Table {tb.name}</div>
            {tb.area && <div className="muted small">{tb.area}</div>}
            {codes[tb.id] ? <img className="qr-img" src={codes[tb.id]} alt={`QR for table ${tb.name}`} /> : <div className="qr-img qr-wait">…</div>}
            <div className="qr-cta" style={{ color: hotel.brandColor }}>Scan to see menu &amp; order</div>
            <div className="qr-cta-hi">मेन्यू देखने और ऑर्डर करने के लिए स्कैन करें</div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
