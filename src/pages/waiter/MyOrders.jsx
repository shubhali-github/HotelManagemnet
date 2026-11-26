import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Empty, PageHead } from '../../components/ui.jsx';
import OrderCard from '../../components/OrderCard.jsx';
import { useActingWaiter } from '../../components/WaiterPicker.jsx';
import { useT } from '../../i18n.js';

export default function MyOrders() {
  const orders = useSelector((s) => s.data.orders);
  const me = useSelector((s) => s.auth.profile);
  const t = useT();
  const acting = useActingWaiter();
  const [mine, setMine] = useState(me.role === 'waiter');
  const [show, setShow] = useState('active');

  const list = orders
    .filter((o) => !mine || o.waiterId === (acting?.id || me.uid))
    .filter((o) => (show === 'active' ? !['closed', 'cancelled', 'served'].includes(o.status) : true))
    .sort((a, b) => {
      // Orders needing attention first: ready food, kitchen messages
      const score = (o) =>
        o.items.some((i) => i.status === 'ready') ? 0 : o.items.some((i) => ['unavailable', 'delayed'].includes(i.status)) ? 1 : 2;
      return score(a) - score(b) || b.createdAt - a.createdAt;
    });

  return (
    <div>
      <PageHead title={mine ? 'My orders' : 'All orders'} sub="Live status from the kitchen. Ready food and kitchen messages are shown first." />
      <div className="toolbar">
        <div className="seg">
          <button className={show === 'active' ? 'on' : ''} onClick={() => setShow('active')}>{t('Active')}</button>
          <button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>{t('Today')}</button>
        </div>
        <div className="seg">
          <button className={mine ? 'on' : ''} onClick={() => setMine(true)}>{t('Mine')}</button>
          <button className={!mine ? 'on' : ''} onClick={() => setMine(false)}>{t('Everyone')}</button>
        </div>
      </div>
      {list.length === 0 ? (
        <Empty icon="🧾" title="No orders here" />
      ) : (
        <div className="orders-grid">{list.map((o) => <OrderCard key={o.id} order={o} />)}</div>
      )}
    </div>
  );
}
