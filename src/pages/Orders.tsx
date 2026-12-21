import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from './components/ui/card';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';

const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const api = base.endsWith('/api') ? base : `${base}/api`;
const statusLabels = { pending: 'New', confirmed: 'Confirmed', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Canceled' } as const;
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
  if (!response.ok || data.success !== true) throw Object.assign(new Error(data.message || 'The order request failed.'), { status: response.status });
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
      setNotice(`Order status: ${statusLabels[updated.status]}.`);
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
    if (queued && !retry) { setError('A stock action has an unconfirmed result. Retry that action before creating another.'); return; }
    if (!queued && action === 'dispatch' && (!trackingNumber || !lines.length)) {
      setError('Enter a tracking number and at least one dispatch quantity.'); return;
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
      setNotice('Stock action recorded.');
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status && status >= 400 && status < 500) sessionStorage.removeItem(key);
      setError((err as Error).message);
    } finally { setBusy(''); }
  }

  if (!token) return <main className="p-8"><Link to="/login" className="underline">Sign in to manage orders</Link></main>;
  const visible = orders.filter(row => (filter === 'all' || row.status === filter) &&
    `${row.customerName} ${row.productName} ${row._id} ${row.lines?.map(line => line.sku || '').join(' ') || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <main className="min-h-screen bg-background px-4 py-8 text-foreground md:px-8">
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link className="text-sm underline" to="/automation/smart-inventory">Smart Inventory</Link>
          <h1 className="mt-2 text-3xl font-bold">Orders</h1><p className="text-muted-foreground">Confirm orders, record dispatches, and release unshipped stock.</p></div>
        <Button variant="outline" disabled={!!busy || loading} onClick={() => void load()}>Refresh orders</Button>
      </div>
      {error && <p role="alert" className="rounded-md border border-red-500/30 p-3">{error}</p>}
      {notice && <p role="status" className="rounded-md border p-3">{notice}</p>}
      <div className="flex flex-wrap gap-3">
        <Input aria-label="Search orders" className="max-w-md" placeholder="Search customer, product, SKU, or order ID" value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="Order status" className="rounded-md border bg-background px-3" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">All statuses</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {loading ? <p role="status">Loading orders…</p> : visible.length === 0 ? <p>No matching orders.</p> : visible.map(order => {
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
            <Badge>{partial ? 'Partially dispatched' : statusLabels[order.status] || order.status}</Badge>
          </div>
          <p className="text-sm">₹{order.totalAmount.toLocaleString('en-IN')} · {new Date(order.createdAt).toLocaleDateString()}
            {order.trackingNumber && ` · Latest tracking: ${order.trackingNumber}`}</p>
          {!tracked && <p className="text-sm text-muted-foreground">{order.quantity} {order.unit} · Legacy order: stock changes must be recorded in the warehouse ledger.</p>}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void fulfill(order, 'dispatch'); }} className="space-y-3">
            {order.lines?.map(line => <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3" key={line._id}>
              <div><strong>{line.productName}{line.sku && ` · ${line.sku}`}</strong>
                <p className="text-sm text-muted-foreground">Ordered {line.orderedQuantity}, shipped {line.shippedQuantity}, canceled {line.cancelledQuantity}, remaining {left(line)} {line.unit}</p></div>
              {canDispatch && left(line) > 0 && <label className="text-sm">Dispatch {line.productName} ({line.unit})<Input type="number" min="0" max={left(line)} step="0.000001"
                value={values?.quantities[line._id] || ''} onChange={e => { const value = e.target.value; updateDraft(order._id, current => ({ ...current, quantities: { ...current.quantities, [line._id]: value } })); }} /></label>}
            </div>)}
            {tracked && canDispatch && <div className="flex flex-wrap items-end gap-2">
              <label>Tracking number<Input required maxLength={100} value={values?.tracking || ''} onChange={e => { const tracking = e.target.value; updateDraft(order._id, current => ({ ...current, tracking })); }} /></label>
              <Button type="submit" disabled={!!busy || queued}>Record dispatch</Button>
            </div>}
          </form>
          <div className="flex flex-wrap gap-2">
            {queued && <Button variant="outline" disabled={!!busy} onClick={() => void fulfill(order, 'dispatch', true)}>Retry unconfirmed stock action</Button>}
            {order.status === 'pending' && <Button disabled={!!busy || queued} onClick={() => void updateStatus(order, 'confirmed')}>Accept order</Button>}
            {order.status === 'confirmed' && <Button variant="outline" disabled={!!busy || queued} onClick={() => void updateStatus(order, 'processing')}>Start processing</Button>}
            {!tracked && order.status === 'processing' && <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void updateStatus(order, 'shipped', values?.tracking.trim()); }}>
              <label>Tracking number<Input required maxLength={100} value={values?.tracking || ''} onChange={e => { const tracking = e.target.value; updateDraft(order._id, current => ({ ...current, tracking })); }} /></label>
              <Button type="submit" disabled={!!busy}>Mark as shipped</Button>
            </form>}
            {order.status === 'shipped' && <Button disabled={!!busy || queued} onClick={() => void updateStatus(order, 'delivered')}>Mark as delivered</Button>}
            {open && <Button variant="outline" disabled={!!busy || queued} onClick={() => setCancel(order._id)}>{tracked ? 'Cancel remaining' : 'Cancel order'}</Button>}
          </div>
          {cancel === order._id && <div className="rounded-md border p-3">
            <p className="mb-2 text-sm">{tracked ? 'Release the unshipped balance? Stock already dispatched will not be added back.' : 'Cancel this legacy order? Portal stock will not change.'}</p>
            <Button variant="destructive" disabled={!!busy} onClick={() => tracked ? void fulfill(order, 'cancel-remaining') : void updateStatus(order, 'cancelled')}>Confirm cancellation</Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => setCancel(undefined)}>Keep order</Button>
          </div>}
        </CardContent></Card>;
      })}
    </div>
  </main>;
}
