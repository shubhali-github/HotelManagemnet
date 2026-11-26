// The printed bill. Same layout on screen, on 58 mm / 80 mm thermal paper and on A4.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal } from './ui.jsx';
import { billLabel, canSerial, escposBytes, isAndroid, printPrefs, printRawBT, printSerial, receiptRows, savePrintPrefs } from '../billing.js';
import { friendlyError, rupee } from '../services/utils.js';
import { toast } from '../store/index.js';
import { useT } from '../i18n.js';

const money = (n) => (Math.round(n * 100) % 100 === 0 ? Math.round(n) : Number(n).toFixed(2));

/** bill = computeBill(...) result or a saved bill document (+ billNo, tableName, createdAt, payment). */
export default function Receipt({ bill, hotel, width = '80', copy = '', draft = false, showUpiQr = true }) {
  const [qr, setQr] = useState('');
  const upi = hotel.upi && !bill.payment?.method && showUpiQr && bill.total > 0;
  useEffect(() => {
    if (!upi) return setQr('');
    const link = `upi://pay?pa=${encodeURIComponent(hotel.upi)}&pn=${encodeURIComponent(hotel.name)}&am=${bill.total}&cu=INR${bill.billNo ? `&tn=${encodeURIComponent('Bill ' + bill.billNo)}` : ''}`;
    QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr).catch(() => setQr(''));
  }, [upi, hotel.upi, hotel.name, bill.total, bill.billNo]);

  const title = bill.taxMode === 'regular' ? 'TAX INVOICE' : bill.taxMode === 'composition' ? 'BILL OF SUPPLY' : 'BILL';
  const when = new Date(bill.paidAt || bill.createdAt || Date.now());
  const label = bill.billNo || billLabel(bill, hotel);

  return (
    <div className={`bill receipt paper-${width} ${bill.status === 'void' ? 'is-void' : ''}`}>
      {bill.taxMode === 'composition' && <div className="rc-center rc-small">Composition taxable person, not eligible to collect tax on supplies</div>}
      <div className="bill-head">
        {hotel.logo && width !== '58' && <img className="rc-logo" src={hotel.logo} alt="" />}
        <strong>{hotel.name}</strong>
        {hotel.address && <div>{hotel.address}</div>}
        {hotel.phone && <div>Ph: {hotel.phone}</div>}
        {hotel.gstin && <div>GSTIN: {hotel.gstin}</div>}
        {hotel.fssai && <div>FSSAI Lic. No: {hotel.fssai}</div>}
        <div className="rc-title">{title}</div>
        {copy && <div className="rc-copy">** {copy} **</div>}
        {bill.status === 'void' && <div className="rc-copy">** VOID **</div>}
        {draft && <div className="rc-draft">DRAFT – not printed yet</div>}
      </div>
      <div className="rc-meta">
        <span>Bill No: <b>{label || '—'}</b></span>
        <span>{bill.tableName}</span>
      </div>
      <div className="rc-meta">
        <span>{when.toLocaleDateString('en-IN')}</span>
        <span>{when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      {bill.taxMode === 'regular' && <div className="rc-small">SAC 996331 · Restaurant service</div>}
      <table className="bill-table">
        <thead>
          <tr><th>Item</th><th>Qty</th>{width !== '58' && <th>Rate</th>}<th>Amt</th></tr>
        </thead>
        <tbody>
          {bill.lines.map((l) => (
            <tr key={l.k}>
              <td>{l.name}</td><td>{l.qty}</td>{width !== '58' && <td>{money(l.price)}</td>}<td>{money(l.amt ?? l.price * l.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bill-sum">
        <div><span>Subtotal</span><span>{money(bill.subtotal)}</span></div>
        {bill.discount > 0 && <div><span>Discount</span><span>− {money(bill.discount)}</span></div>}
        {bill.taxMode === 'regular' && (
          <>
            {bill.discount > 0 && <div><span>Taxable value</span><span>{money(bill.taxable)}</span></div>}
            <div><span>CGST @ {bill.rate / 2}%</span><span>{money(bill.cgst)}</span></div>
            <div><span>SGST @ {bill.rate / 2}%</span><span>{money(bill.sgst)}</span></div>
          </>
        )}
        {!!bill.roundOff && <div><span>Round off</span><span>{bill.roundOff > 0 ? '+' : ''}{money(bill.roundOff)}</span></div>}
        <div className="bill-total"><span>TOTAL</span><span>{rupee(bill.total)}</span></div>
      </div>
      {bill.payment?.parts?.length ? (
        <div className="bill-foot">Paid: {bill.payment.parts.map((x) => `${x.method} ${rupee(x.amount)}`).join(' + ')}</div>
      ) : (
        bill.payment?.method && <div className="bill-foot">Paid by {bill.payment.method}</div>
      )}
      {bill.customer?.phone && <div className="bill-foot rc-small">Customer: {bill.customer.name || ''} {bill.customer.phone.replace(/^(\d{2})\d{5}/, '$1•••••')}</div>}
      {qr && (
        <div className="bill-foot">
          <img className="rc-qr" src={qr} alt="UPI QR" />
          <div>Scan & pay {rupee(bill.total)} · {hotel.upi}</div>
        </div>
      )}
      <div className="bill-foot">{hotel.footer || 'Thank you! Visit again 🙏'}</div>
    </div>
  );
}

/** Which printer this phone / PC uses. Saved on the device. */
export function PrinterSetup({ hotel, onClose, children }) {
  const t = useT();
  const [p, setP] = useState(() => printPrefs(hotel));
  const set = (k, v) => setP({ ...p, [k]: v });

  async function test() {
    const demo = {
      tableName: 'Test',
      billNo: 'TEST',
      lines: [{ k: '1', name: 'Test item', price: 100, qty: 1, amt: 100 }],
      subtotal: 100, discount: 0, taxable: 100, taxMode: 'none', rate: 0, cgst: 0, sgst: 0, roundOff: 0, total: 100,
    };
    try {
      savePrintPrefs(p);
      const bytes = escposBytes(receiptRows(demo, hotel, { width: p.width === 'a4' ? '80' : p.width, copy: 'TEST PRINT' }));
      if (p.mode === 'rawbt') printRawBT(bytes);
      else if (p.mode === 'serial') await printSerial(bytes);
      else toast(t('Use the Print button on a bill to test the print dialog.'), 'info', 5000);
    } catch (e) {
      toast(friendlyError(e), 'error', 6000);
    }
  }

  return (
    <Modal
      title="🖨 Printer on this device"
      onClose={onClose}
      footer={
        <>
          <button className="btn mr-auto" onClick={test}>{t('Test print')}</button>
          <button className="btn btn-primary" onClick={() => { savePrintPrefs(p); toast(t('Printer saved'), 'success'); onClose(); }}>{t('Save')}</button>
        </>
      }
    >
      <div className="form">
        <label>
          {t('Paper size')}
          <div className="seg seg-full no-cap">
            {[['58', '58 mm (2 inch)'], ['80', '80 mm (3 inch)'], ['a4', 'A4 / normal']].map(([k, l]) => (
              <button key={k} type="button" className={p.width === k ? 'on' : ''} onClick={() => set('width', k)}>{l}</button>
            ))}
          </div>
        </label>
        <div className="printer-modes">
          <label className={`printer-mode ${p.mode === 'browser' ? 'on' : ''}`}>
            <input type="radio" checked={p.mode === 'browser'} onChange={() => set('mode', 'browser')} />
            <div>
              <b>{t('Print dialog (any printer)')}</b>
              <div className="muted small">{t('Windows / USB / Wi-Fi printers and printers installed on the phone. Hindi & Marathi print fine.')}</div>
            </div>
          </label>
          <label className={`printer-mode ${p.mode === 'rawbt' ? 'on' : ''}`}>
            <input type="radio" checked={p.mode === 'rawbt'} onChange={() => set('mode', 'rawbt')} />
            <div>
              <b>{t('Bluetooth printer – Android (RawBT app)')}</b>
              <div className="muted small">
                {t('Install the free “RawBT” app from Play Store, pair the printer in it once. One tap prints. English text only.')}
                {!isAndroid() && <> · <i>{t('This device is not Android.')}</i></>}
              </div>
            </div>
          </label>
          <label className={`printer-mode ${p.mode === 'serial' ? 'on' : ''} ${canSerial() ? '' : 'is-off'}`}>
            <input type="radio" disabled={!canSerial()} checked={p.mode === 'serial'} onChange={() => set('mode', 'serial')} />
            <div>
              <b>{t('Direct USB / Bluetooth – Chrome on PC')}</b>
              <div className="muted small">
                {t('No print dialog. Chrome asks to pick the printer the first time. English text only.')}
                {!canSerial() && <> · <i>{t('Not supported in this browser.')}</i></>}
              </div>
            </div>
          </label>
        </div>
        {children}
      </div>
    </Modal>
  );
}
