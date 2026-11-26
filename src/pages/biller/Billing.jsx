// Billing counter: running tables with their bill status, today's settled bills, reprint (DUPLICATE) and void (admin).
import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Empty, Modal, PageHead } from '../../components/ui.jsx';
import BillModal from '../../components/BillModal.jsx';
import Receipt, { PrinterSetup } from '../../components/Receipt.jsx';
import ReasonModal from '../../components/ReasonModal.jsx';
import { selectOrdersByTable } from '../../store/selectors.js';
import { markPrinted, voidBill } from '../../services/api.js';
import { VOID_REASONS, can, computeBill, paymentParts, printPrefs, printReceipt, whatsappBillUrl } from '../../billing.js';
import { fmtTime, friendlyError, rupee, timeAgo } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT } from '../../i18n.js';

export default function Billing() {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotel);
  const tables = useSelector((s) => s.data.tables);
  const bills = useSelector((s) => s.data.bills);
  const byTable = useSelector(selectOrdersByTable);
  const [open, setOpen] = useState(null);
  const [view, setView] = useState(null);
  const [printer, setPrinter] = useState(false);
  const prefs = printPrefs(hotel);

  const running = useMemo(
    () =>
      tables
        .filter((tb) => byTable[tb.id]?.length)
        .map((tb) => {
          const orders = byTable[tb.id];
          const bill = bills.find((b) => b.id === tb.billId && b.status === 'unpaid');
          const calc = computeBill(orders, hotel, { type: 'amt', value: bill?.discount || 0 });
          const cooking = orders.some((o) => o.items.some((i) => ['new', 'cooking', 'delayed'].includes(i.status)));
          const first = Math.min(...orders.map((o) => o.createdAt || Date.now()));
          return { tb, orders, calc, bill, cooking, first };
        })
        .sort((a, b) => a.first - b.first),
    [tables, byTable, bills, hotel]
  );
  const settled = useMemo(() => bills.filter((b) => b.status !== 'unpaid').sort((a, b) => (b.paidAt || b.createdAt) - (a.paidAt || a.createdAt)), [bills]);
  const paid = settled.filter((b) => b.status === 'paid');
  const byMethod = {};
  for (const b of paid) for (const x of paymentParts(b)) byMethod[x.method] = (byMethod[x.method] || 0) + x.amount;

  return (
    <div>
      <PageHead title="Billing" sub={t('{n} tables running · {m} bills today', { n: running.length, m: paid.length })}>
        <button className="btn" onClick={() => setPrinter(true)}>🖨 {t('Printer')}: {prefs.width === 'a4' ? 'A4' : `${prefs.width} mm`}</button>
      </PageHead>

      <div className="stats">
        <div className="stat stat-accent"><span>{t('Collected today')}</span><strong>{rupee(paid.reduce((s, b) => s + b.total, 0))}</strong><small>{paid.length} {t('bills')}</small></div>
        {Object.entries(byMethod).map(([m, v]) => (
          <div key={m} className="stat"><span>{t(m)}</span><strong>{rupee(v)}</strong></div>
        ))}
        <div className="stat"><span>{t('Running tables')}</span><strong>{rupee(running.reduce((s, r) => s + r.calc.total, 0))}</strong><small>{running.length} {t('tables')}</small></div>
      </div>

      <h3>{t('Running tables')}</h3>
      {running.length === 0 ? (
        <Empty icon="🪑" title="No running tables" />
      ) : (
        <div className="bill-grid">
          {running.map(({ tb, orders, calc, bill, cooking, first }) => {
            const changed = bill && bill.sig !== calc.sig;
            return (
              <button key={tb.id} className={`card bill-card ${changed ? 'is-warn' : bill ? 'is-printed' : ''}`} onClick={() => setOpen({ table: tb, orders })}>
                <div className="row between">
                  <strong>{tb.name}</strong>
                  <b>{rupee(calc.total)}</b>
                </div>
                <div className="muted small">{calc.lines.reduce((s, l) => s + l.qty, 0)} {t('items')} · {timeAgo(first)}</div>
                <div className="row gap-sm wrap">
                  {changed ? (
                    <span className="pill pill-warn">⚠ {t('Changed after print')}</span>
                  ) : bill ? (
                    <span className="pill pill-ok">🖨 {bill.billNo}</span>
                  ) : (
                    <span className="pill">{t('Not billed yet')}</span>
                  )}
                  {cooking && <span className="pill pill-info">👨‍🍳 {t('In kitchen')}</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <h3>{t('Bills today')}</h3>
      {settled.length === 0 ? (
        <Empty icon="🧾" title="No bills yet today" />
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t('Bill No')}</th><th>{t('Time')}</th><th>{t('Table')}</th><th>{t('Amount')}</th><th>{t('Payment')}</th><th>{t('By')}</th><th /></tr>
            </thead>
            <tbody>
              {settled.map((b) => (
                <tr key={b.id} className={`clickable ${b.status === 'void' ? 'row-void' : ''}`} onClick={() => setView(b)}>
                  <td><b>{b.billNo}</b>{b.rev > 1 && <span className="muted small"> · rev {b.rev}</span>}</td>
                  <td>{fmtTime(b.paidAt || b.createdAt)}</td>
                  <td>{b.tableName}</td>
                  <td>{rupee(b.total)}{b.discount > 0 && <div className="muted small">−{rupee(b.discount)}</div>}</td>
                  <td>{b.status === 'void' ? <Badge status="rejected">VOID</Badge> : t(b.payment?.method || '')}</td>
                  <td className="small">{b.paidByName || b.createdByName}</td>
                  <td className="small muted">{(b.printCount || 0) > 1 ? `🖨×${b.printCount}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && <BillModal table={open.table} orders={open.orders} onClose={() => setOpen(null)} />}
      {view && <BillView bill={bills.find((b) => b.id === view.id) || view} onClose={() => setView(null)} />}
      {printer && <PrinterSetup hotel={hotel} onClose={() => setPrinter(false)} />}
    </div>
  );
}

/** A settled bill: reprint (marked DUPLICATE) and, for the admin, void with a reason. */
export function BillView({ bill, onClose }) {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotel);
  const profile = useSelector((s) => s.auth.profile);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const prefs = printPrefs(hotel);
  const copy = (bill.printCount || 0) >= 1 ? 'DUPLICATE' : '';

  async function reprint() {
    setBusy(true);
    try {
      await printReceipt(bill, hotel, { copy });
      await markPrinted(bill);
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
    setBusy(false);
  }

  return (
    <Modal
      title={`${t('Bill')} ${bill.billNo}`}
      onClose={onClose}
      footer={
        <>
          {bill.status === 'paid' && can(hotel, profile, 'void') && (
            <button className="btn btn-danger mr-auto" onClick={() => setAsk(true)}>{t('Void bill')}</button>
          )}
          {bill.status === 'paid' && bill.customer?.phone && (
            <a className="btn btn-wa" href={whatsappBillUrl(bill, hotel, bill.customer.phone)} target="_blank" rel="noreferrer">📲 WhatsApp</a>
          )}
          {bill.status !== 'void' && <button className="btn btn-primary" disabled={busy} onClick={reprint}>🖨 {copy ? t('Reprint (DUPLICATE)') : t('Print')}</button>}
        </>
      }
    >
      <div className="print-area">
        <Receipt bill={bill} hotel={hotel} width={prefs.width} copy={copy} />
      </div>
      <div className="muted small no-print bill-trail">
        <div>{t('Made by')} {bill.createdByName} · {t('Paid to')} {bill.paidByName || '—'}</div>
        {bill.rev > 1 && <div>⚠ {t('Changed {n} times before payment', { n: bill.rev - 1 })}</div>}
        {bill.discount > 0 && <div>{t('Discount')} {rupee(bill.discount)} · {t(bill.discountReason || '')}</div>}
        {(bill.printCount || 0) > 0 && <div>🖨 {t('Printed {n} times', { n: bill.printCount })}</div>}
        {bill.status === 'void' && <div className="text-danger">VOID · {t(bill.voidReason)} · {bill.voidedByName}</div>}
      </div>
      {ask && (
        <ReasonModal
          title={t('Void bill') + ' ' + bill.billNo}
          text={t('The bill number stays in the records as VOID. The table opens again so it can be billed correctly.')}
          reasons={VOID_REASONS}
          okLabel="Void bill"
          onClose={() => setAsk(false)}
          onConfirm={({ reason }) =>
            voidBill(bill, reason)
              .then(() => { toast(t('Bill voided'), 'success'); onClose(); })
              .catch((e) => { toast(friendlyError(e), 'error'); throw e; })
          }
        />
      )}
    </Modal>
  );
}
