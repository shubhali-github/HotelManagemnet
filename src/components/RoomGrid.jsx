// Draws a room as rows x columns. Each cell is a table or a blank space.
// Row labels (e.g. "Window side") are shown at the start of each row.
import { useT } from '../i18n.js';

export function roomTables(room, tables) {
  return tables.filter((t) => t.roomId === room.id && t.row != null && t.row < room.rows && t.col != null && t.col < room.cols);
}

/** Tables that are not inside any room's grid (old tables, deleted rooms, rooms made smaller). */
export function unplacedTables(rooms, tables) {
  const placed = new Set();
  for (const r of rooms) for (const t of roomTables(r, tables)) placed.add(t.id);
  return tables.filter((t) => !placed.has(t.id));
}

export default function RoomGrid({ room, tables, renderCell, onRowLabel, editable = false }) {
  const t = useT();
  const inRoom = roomTables(room, tables);
  const at = {};
  for (const tb of inRoom) at[`${tb.row}-${tb.col}`] ||= tb;
  const hasLabels = editable || (room.rowLabels || []).some(Boolean);

  return (
    <div className="room-grid-wrap">
      <div
        className={`room-grid ${hasLabels ? 'with-labels' : ''}`}
        style={{ gridTemplateColumns: `${hasLabels ? 'minmax(56px, 110px) ' : ''}repeat(${room.cols}, minmax(var(--cell-min, 108px), 1fr))` }}
      >
        {Array.from({ length: room.rows }).map((_, row) => [
          hasLabels &&
            (editable ? (
              <input
                key={`l${row}`}
                className="row-label-input"
                value={(room.rowLabels || [])[row] || ''}
                placeholder={`${t('Row')} ${row + 1}`}
                onChange={(e) => onRowLabel?.(row, e.target.value)}
              />
            ) : (
              <div key={`l${row}`} className="row-label">{(room.rowLabels || [])[row] || ''}</div>
            )),
          ...Array.from({ length: room.cols }).map((__, col) => (
            <div key={`${row}-${col}`} className="room-cell">
              {renderCell(at[`${row}-${col}`] || null, row, col)}
            </div>
          )),
        ])}
      </div>
    </div>
  );
}
