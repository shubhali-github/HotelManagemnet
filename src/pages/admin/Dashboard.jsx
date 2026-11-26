import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Badge, DishImage, Empty, PageHead, VegMark } from '../../components/ui.jsx';
import { orderTotal, selectTopDishes } from '../../store/selectors.js';
import { loadSampleData } from '../../services/seed.js';
import { fmtTime, rupee, todayISO, friendlyError } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT, useLang, localName } from '../../i18n.js';
import { stockStatus } from '../../inventory.js';

export default function Dashboard() {
  const { orders, tables, dishes, leaves, staff, loaded, hotel, inventory } = useSelector((s) => s.data);
  const lowStock = (inventory || []).filter((i) => stockStatus(i) !== 'ok');
  const top = useSelector(selectTopDishes);
  const t = useT();
  const lang = useLang();
  const [seeding, setSeeding] = useState(false);

  const stats = useMemo(() => {
    const valid = orders.filter((o) => o.status !== 'cancelled');
    const sales = valid.reduce((s, o) => s + orderTotal(o), 0);
    const paid = valid.filter((o) => o.status === 'closed').reduce((s, o) => s + orderTotal(o), 0);
    const today = todayISO();
    const onLeave = leaves.filter((l) => l.status === 'approved' && l.from <= today && (l.to || l.from) >= today);
    const pendingLeaves = leaves.filter((l) => l.status === 'pending');
    const inKitchen = orders.flatMap((o) => o.items).filter((i) => ['new', 'cooking', 'delayed'].includes(i.status)).length;
    // Today's most ordered
    const todayCount = {};
    for (const o of valid)
      for (const i of o.items)
        if (!['unavailable', 'cancelled', 'moved'].includes(i.status) && !i.direct) todayCount[i.dishId] = (todayCount[i.dishId] || 0) + i.qty;
    const todayTop = Object.entries(todayCount)
      .map(([id, qty]) => ({ dish: dishes.find((d) => d.id === id), qty }))
      .filter((x) => x.dish && !x.dish.direct)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
    return {
      sales,
      paid,
      orders: valid.length,
      busyTables: tables.filter((t) => t.status === 'occupied').length,
      onLeave,
      pendingLeaves,
      inKitchen,
      todayTop,
    };
  }, [orders, tables, leaves, dishes]);

  async function seed() {
    setSeeding(true);
    try {
      await loadSampleData();
      toast('Sample menu, ingredients and tables added', 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
    setSeeding(false);
  }

  const max = top[0]?.orderCount || 1;
  const staffName = (id) => staff.find((s) => s.id === id)?.name || '—';

  return (
    <div>
      <PageHead
        title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'} 👋`}
        sub={`${hotel.name} · ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}`}
      >
        <Link className="btn btn-primary" to="/waiter">{t('+ New order')}</Link>
      </PageHead>

      {loaded.dishes && dishes.length === 0 && (
        <div className="card hero-card">
          <div>
            <h2>Let's set up your restaurant</h2>
            <p>Add your menu and tables, or start with a sample Indian menu (Paneer, Mushroom, Biryani…) and 9 tables. You can edit everything later.</p>
          </div>
          <div className="row gap">
            <button className="btn btn-primary" onClick={seed} disabled={seeding}>
              {seeding ? 'Adding…' : '✨ Load sample menu'}
            </button>
            <Link className="btn" to="/admin/menu">Add my own dishes</Link>
          </div>
        </div>
      )}

      {hotel.features.inventory && lowStock.length > 0 && (
        <Link to="/inventory" className="alert alert-warn stock-low-link">
          📦 <b>{t('{n} stock item(s) low or finished', { n: lowStock.length })}:</b> {lowStock.slice(0, 6).map((i) => localName(i, lang)).join(', ')} →
        </Link>
      )}

      <div className="stats">
        <div className="stat stat-accent">
          <span>{t("Today's sales")}</span>
          <strong>{rupee(stats.sales)}</strong>
          <small>{rupee(stats.paid)} collected</small>
        </div>
        <div className="stat">
          <span>{t('Orders today')}</span>
          <strong>{stats.orders}</strong>
          <small>{stats.inKitchen} items in kitchen</small>
        </div>
        <div className="stat">
          <span>{t('Tables occupied')}</span>
          <strong>
            {stats.busyTables}/{tables.length}
          </strong>
          <small>
            <Link to="/waiter">View tables →</Link>
          </small>
        </div>
        {hotel.features.leave && <div className="stat">
          <span>{t('Staff on leave')}</span>
          <strong>{stats.onLeave.length}</strong>
          <small>
            {stats.pendingLeaves.length ? (
              <Link to="/admin/leaves">{stats.pendingLeaves.length} request(s) waiting →</Link>
            ) : (
              'No pending requests'
            )}
          </small>
        </div>}
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <h3>{t('🏆 Most ordered dishes (all time)')}</h3>
            <Link to="/admin/menu" className="muted small">Menu →</Link>
          </div>
          {top.length === 0 ? (
            <Empty icon="📈" title="No orders yet">The ranking fills up as waiters take orders.</Empty>
          ) : (
            <ol className="rank-list">
              {top.slice(0, 10).map((d, i) => (
                <li key={d.id}>
                  <span className={`rank rank-${i + 1}`}>{i + 1}</span>
                  <DishImage dish={d} className="thumb" />
                  <div className="rank-body">
                    <div className="row between">
                      <span>
                        <VegMark veg={d.veg} /> {localName(d, lang)}
                      </span>
                      <strong>{d.orderCount}</strong>
                    </div>
                    <div className="bar">
                      <div style={{ width: `${(d.orderCount / max) * 100}%` }} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="stack">
          <section className="card">
            <h3>{t("🔥 Today's favourites")}</h3>
            {stats.todayTop.length === 0 ? (
              <p className="muted">Nothing ordered yet today.</p>
            ) : (
              <div className="chips-list">
                {stats.todayTop.map(({ dish, qty }) => (
                  <div key={dish.id} className="mini-dish">
                    <DishImage dish={dish} className="thumb" />
                    <span>{localName(dish, lang)}</span>
                    <b>×{qty}</b>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <h3>{t('🧾 Latest orders')}</h3>
              <Link to="/admin/orders" className="muted small">All →</Link>
            </div>
            {orders.length === 0 ? (
              <p className="muted">No orders yet today.</p>
            ) : (
              <table className="table compact">
                <tbody>
                  {[...orders]
                    .sort((a, b) => b.createdAt - a.createdAt)
                    .slice(0, 6)
                    .map((o) => (
                      <tr key={o.id}>
                        <td><b>{o.tableName}</b></td>
                        <td className="muted">{o.waiterName}</td>
                        <td>{fmtTime(o.createdAt)}</td>
                        <td>{rupee(orderTotal(o))}</td>
                        <td><Badge status={o.status} /></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </section>

          {stats.onLeave.length > 0 && (
            <section className="card">
              <h3>{t('🗓️ On leave today')}</h3>
              <ul className="plain-list">
                {stats.onLeave.map((l) => (
                  <li key={l.id}>
                    {l.staffName || staffName(l.staffId)} <span className="muted">· {l.type}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
