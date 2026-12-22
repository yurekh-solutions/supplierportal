import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, PackageCheck, Truck } from 'lucide-react';
import { Card, CardContent } from './components/ui/card';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';

const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const api = base.endsWith('/api') ? base : `${base}/api`;
// Words a supplier uses while talking to a buyer, not warehouse terms.
const statusLabels = { pending: 'New order', confirmed: 'I accepted', processing: 'Preparing', shipped: 'Sent', delivered: 'Delivered', cancelled: 'Cancelled' } as const;
type OrderStatus = keyof typeof statusLabels;
interface Line { _id: string; productName: string; sku?: string; unit: string; orderedQuantity: number; shippedQuantity: number; cancelledQuantity: number }
interface Order {
  _id: string; customerName: string; customerPhone: string; productName: string; quantity?: number; unit?: string;
  totalAmount: number; status: OrderStatus; deliveryAddress: string; trackingNumber?: string; createdAt: string; lines?: Line[];
}
const left = (line: Line) => Number((line.orderedQuantity - line.shippedQuantity - line.cancelledQuantity).toFixed(6));

async function request<T>(path: string, token: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${api}/orders${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options?.body && { 'Content-Type': 'application/json' }) } });
  const data = await response.json();
  if (!response.ok || data.success !== true) throw Object.assign(new Error(data.message || 'Something went wrong. Please try again.'), { status: response.status });
  return data.data;
}

export default function Orders() {
  const token = localStorage.getItem('supplierToken');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [draft, setDraft] = useState<Record<string, { tracking: string; quantities: Record<string, string> }>>({});
  const [cancel, setCancel] = useState<string>();
  const load = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    setLoading(true); setError('');
    try { setOrders(await request<Order[]>('/supplier', token)); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  function updateDraft(id: string, changes: (value: { tracking: string; quantities: Record<string, string> }) => { tracking: string; quantities: Record<string, string> }) {
    setDraft(current => ({ ...current, [id]: changes(current[id] || { tracking: '', quantities: {} }) }));
  }
  async function updateStatus(order: Order, status: OrderStatus, trackingNumber?: string) {
    if (!token || busy) return;
    setBusy(order._id); setError(''); setNotice('');
    try {
      const updated = await request<Order>(`/${order._id}/status`, token, { method: 'PUT', body: JSON.stringify({ status, trackingNumber }) });
      setOrders(current => current.map(row => row._id === updated._id ? updated : row));
      setNotice(`Saved. This order is now "${statusLabels[updated.status]}".`);
      setCancel(undefined);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(''); }
  }
  async function fulfill(order: Order, action: 'dispatch' | 'cancel-remaining', retry = false) {
    if (!token || busy) return;
    const values = draft[order._id];
    const lines = (order.lines || []).filter(line => Number(values?.quantities[line._id]) > 0)
      .map(line => ({ lineId: line._id, quantity: Number(values?.quantities[line._id]) }));
    const trackingNumber = values?.tracking.trim();
    const key = `ritzyard.fulfillment.${order._id}`;
    const queued = sessionStorage.getItem(key);
    if (queued && !retry) { setError('Your last save did not finish. Press "Try saving again" below before doing anything else.'); return; }
    if (!queued && action === 'dispatch' && (!trackingNumber || !lines.length)) {
      setError('Please write the transport number and how much you are sending.'); return;
    }
    const body = queued || JSON.stringify({ operationId: crypto.randomUUID(), action,
      ...(action === 'dispatch' && { trackingNumber, lines }) });
    setBusy(order._id); setError(''); setNotice('');
    try {
      sessionStorage.setItem(key, body);
      const updated = await request<Order>(`/${order._id}/fulfillment`, token, { method: 'POST', body });
      sessionStorage.removeItem(key);
      setOrders(current => current.map(row => row._id === updated._id ? updated : row));
      updateDraft(order._id, () => ({ tracking: '', quantities: {} }));
      setCancel(undefined);
      setNotice('Saved. Your stock is updated.');
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status && status >= 400 && status < 500) sessionStorage.removeItem(key);
      setError((err as Error).message);
    } finally { setBusy(''); }
  }

  if (!token) return <main className="p-8"><Link to="/login" className="underline">Sign in to see your orders</Link></main>;
  const visible = orders.filter(row => (filter === 'all' || row.status === filter) &&
    `${row.customerName} ${row.productName} ${row._id} ${row.lines?.map(line => line.sku || '').join(' ') || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <main className="min-h-screen bg-background px-4 py-8 text-foreground md:px-8">
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link className="text-sm underline" to="/automation/smart-inventory">My Stock</Link>
          <h1 className="mt-2 text-3xl font-bold">Orders</h1><p className="text-muted-foreground">Say yes to an order, send the goods, and your stock updates itself.</p></div>
        <Button variant="outline" disabled={!!busy || loading} onClick={() => void load()}>Refresh</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: CheckCircle2, step: '1', title: 'Say yes', text: 'Press "Yes, I will supply" if you can send this order.' },
          { icon: PackageCheck, step: '2', title: 'Pack and send', text: 'Write how much you are sending and the transport number.' },
          { icon: Truck, step: '3', title: 'We update stock', text: 'Sent stock is removed. Anything you cannot send comes back.' },
        ].map(({ icon: Icon, step, title, text }) => <div className="flex gap-3 rounded-md border p-3" key={step}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
          <div><p className="text-sm font-semibold">{step}. {title}</p><p className="text-sm text-muted-foreground">{text}</p></div>
        </div>)}
      </div>
      {error && <p role="alert" className="rounded-md border border-red-500/30 p-3">{error}</p>}
      {notice && <p role="status" className="rounded-md border p-3">{notice}</p>}
      <div className="flex flex-wrap gap-3">
        <Input aria-label="Search orders" className="max-w-md" placeholder="Search buyer, product, or order number" value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="Order status" className="rounded-md border bg-background px-3" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">All orders</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {loading ? <p role="status">Loading your orders…</p> : visible.length === 0 ? <p>No orders here yet.</p> : visible.map(order => {
        const tracked = !!order.lines?.length;
        const open = ['pending', 'confirmed', 'processing'].includes(order.status);
        const canDispatch = ['confirmed', 'processing'].includes(order.status);
        const values = draft[order._id];
        const queued = !!sessionStorage.getItem(`ritzyard.fulfillment.${order._id}`);
        const partial = tracked && order.lines!.some(line => line.shippedQuantity > 0) && order.lines!.some(line => left(line) > 0);
        return <Card key={order._id}><CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="font-bold">Order #{order._id.slice(-8)} · {order.productName}</h2>
              <p className="text-sm text-muted-foreground">{order.customerName} · {order.customerPhone} · {order.deliveryAddress}</p></div>
            <Badge>{partial ? 'Part sent' : statusLabels[order.status] || order.status}</Badge>
          </div>
          <p className="text-sm">₹{order.totalAmount.toLocaleString('en-IN')} · {new Date(order.createdAt).toLocaleDateString()}
            {order.trackingNumber && ` · Last transport number: ${order.trackingNumber}`}</p>
          {!tracked && <p className="text-sm text-muted-foreground">{order.quantity} {order.unit} · Old order: please change your stock yourself on the My Stock page.</p>}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void fulfill(order, 'dispatch'); }} className="space-y-3">
            {order.lines?.map(line => <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3" key={line._id}>
              <div><strong>{line.productName}{line.sku && ` · ${line.sku}`}</strong>
                <p className="text-sm text-muted-foreground">You agreed {line.orderedQuantity}, sent {line.shippedQuantity}, cancelled {line.cancelledQuantity}, left to send {left(line)} {line.unit}</p></div>
              {canDispatch && left(line) > 0 && <label className="text-sm">How much are you sending now? ({line.unit})<Input type="number" min="0" max={left(line)} step="0.000001"
                value={values?.quantities[line._id] || ''} onChange={e => { const value = e.target.value; updateDraft(order._id, current => ({ ...current, quantities: { ...current.quantities, [line._id]: value } })); }} /></label>}
            </div>)}
            {tracked && canDispatch && <div className="flex flex-wrap items-end gap-2">
              <label>Transport / courier number<Input required maxLength={100} placeholder="Example: GJ01AB1234" value={values?.tracking || ''} onChange={e => { const tracking = e.target.value; updateDraft(order._id, current => ({ ...current, tracking })); }} /></label>
              <Button type="submit" disabled={!!busy || queued}>I have sent it</Button>
            </div>}
          </form>
          <div className="flex flex-wrap gap-2">
            {queued && <Button variant="outline" disabled={!!busy} onClick={() => void fulfill(order, 'dispatch', true)}>Try saving again</Button>}
            {order.status === 'pending' && <Button disabled={!!busy || queued} onClick={() => void updateStatus(order, 'confirmed')}>Yes, I will supply</Button>}
            {order.status === 'confirmed' && <Button variant="outline" disabled={!!busy || queued} onClick={() => void updateStatus(order, 'processing')}>I am preparing it</Button>}
            {!tracked && order.status === 'processing' && <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void updateStatus(order, 'shipped', values?.tracking.trim()); }}>
              <label>Transport / courier number<Input required maxLength={100} value={values?.tracking || ''} onChange={e => { const tracking = e.target.value; updateDraft(order._id, current => ({ ...current, tracking })); }} /></label>
              <Button type="submit" disabled={!!busy}>I have sent it</Button>
            </form>}
            {order.status === 'shipped' && <Button disabled={!!busy || queued} onClick={() => void updateStatus(order, 'delivered')}>Buyer received it</Button>}
            {open && <Button variant="outline" disabled={!!busy || queued} onClick={() => setCancel(order._id)}>{tracked ? 'I cannot supply the rest' : 'Cancel this order'}</Button>}
          </div>
          {cancel === order._id && <div className="rounded-md border p-3">
            <p className="mb-2 text-sm">{tracked ? 'We will free the stock you have not sent. Anything already sent stays sold.' : 'Cancel this old order? Your stock numbers will not change.'}</p>
            <Button variant="destructive" disabled={!!busy} onClick={() => tracked ? void fulfill(order, 'cancel-remaining') : void updateStatus(order, 'cancelled')}>Yes, cancel it</Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => setCancel(undefined)}>No, keep it</Button>
          </div>}
        </CardContent></Card>;
      })}
    </div>
  </main>;
}
