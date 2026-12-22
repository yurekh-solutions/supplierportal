import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Inbox, IndianRupee, PackageCheck, RefreshCw, Truck } from 'lucide-react';
import { Card, CardContent } from './components/ui/card';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import SupplierShell from './components/SupplierShell';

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

// Soft colours so a supplier can see at a glance what still needs them.
const statusStyles: Record<OrderStatus, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
  confirmed: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30',
  processing: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30',
  shipped: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/30',
  delivered: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/30',
  cancelled: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-500/10 dark:text-gray-300 dark:border-gray-500/30',
};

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

  if (!token) return <SupplierShell>
    <Card className="mx-auto max-w-md border-white/60 bg-white/80 shadow-lg backdrop-blur-xl dark:bg-white/5">
      <CardContent className="space-y-4 p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ClipboardList className="h-7 w-7" /></span>
        <h1 className="text-xl font-bold">Sign in to see your orders</h1>
        <p className="text-sm text-muted-foreground">When a buyer confirms your quote, the order lands here. You accept it, send the goods, and your stock updates itself.</p>
        <Link to="/login"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Sign in</Button></Link>
      </CardContent>
    </Card>
  </SupplierShell>;

  const visible = orders.filter(row => (filter === 'all' || row.status === filter) &&
    `${row.customerName} ${row.productName} ${row._id} ${row.lines?.map(line => line.sku || '').join(' ') || ''}`.toLowerCase().includes(search.toLowerCase()));
  const needsAnswer = orders.filter(row => row.status === 'pending').length;
  const readyToSend = orders.filter(row => ['confirmed', 'processing'].includes(row.status)).length;
  const onTheWay = orders.filter(row => row.status === 'shipped').length;
  const completedValue = orders.filter(row => row.status === 'delivered').reduce((sum, row) => sum + Number(row.totalAmount || 0), 0);

  return <SupplierShell>
    <div className="space-y-6">
      {/* Where the supplier stands right now */}
      <section className="relative overflow-hidden rounded-3xl border border-white/60 bg-white/70 shadow-lg backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#c1482b] via-primary to-secondary" />
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">My Orders</p>
              <h1 className="mt-1 text-3xl font-bold sm:text-4xl">Orders</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Say yes to an order, send the goods, and your stock updates itself.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" disabled={!!busy || loading} onClick={() => void load()}>
                <RefreshCw className="mr-2 h-4 w-4" /> Refresh
              </Button>
              <Link to="/automation/smart-inventory">
                <Button variant="outline" className="border-primary/30 text-primary hover:bg-primary/5">My Stock</Button>
              </Link>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Waiting for your answer', value: needsAnswer, icon: Inbox, tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30' },
              { label: 'Ready to send', value: readyToSend, icon: PackageCheck, tone: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30' },
              { label: 'On the way', value: onTheWay, icon: Truck, tone: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/30' },
              { label: 'Completed value', value: completedValue ? `₹${completedValue.toLocaleString('en-IN')}` : '—', icon: IndianRupee, tone: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/30' },
            ].map(tile => <div key={tile.label} className={`rounded-2xl border p-4 ${tile.tone}`}>
              <div className="flex items-center gap-2"><tile.icon className="h-4 w-4" /><p className="text-xs font-semibold uppercase tracking-wide">{tile.label}</p></div>
              <p className="mt-2 text-2xl font-bold">{tile.value}</p>
            </div>)}
          </div>
        </div>
      </section>

      {/* The three steps, in order */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: CheckCircle2, step: '1', title: 'Say yes', text: 'Press "Yes, I will supply" if you can send this order.' },
          { icon: PackageCheck, step: '2', title: 'Pack and send', text: 'Write how much you are sending and the transport number.' },
          { icon: Truck, step: '3', title: 'We update stock', text: 'Sent stock is removed. Anything you cannot send comes back.' },
        ].map(({ icon: Icon, step, title, text }) => <div className="relative overflow-hidden rounded-2xl border border-white/60 bg-white/70 p-4 shadow-sm backdrop-blur-xl transition-shadow hover:shadow-md dark:bg-white/5 dark:border-white/10" key={step}>
          <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#c1482b] to-[#e05a38]" />
          <div className="flex gap-3 pl-1">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
            <div><p className="text-sm font-semibold">{step}. {title}</p><p className="text-sm text-muted-foreground">{text}</p></div>
          </div>
        </div>)}
      </div>

      {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300">{notice}</p>}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/60 bg-white/70 p-3 backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
        <Input aria-label="Search orders" className="max-w-md bg-white/80 dark:bg-black/20" placeholder="Search buyer, product, or order number" value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="Order status" className="h-10 rounded-md border bg-background px-3 text-sm" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">All orders</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <p className="ml-auto text-sm text-muted-foreground">{visible.length} of {orders.length} shown</p>
      </div>

      {loading ? <div className="space-y-3">{[0, 1].map(index => <div key={index} className="h-40 animate-pulse rounded-3xl border border-white/60 bg-white/60 dark:bg-white/5" />)}</div>
        : visible.length === 0 ? <Card className="border-white/60 bg-white/70 shadow-sm backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
          <CardContent className="p-10 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Inbox className="h-7 w-7" /></span>
            <h2 className="mt-4 text-lg font-bold">{orders.length === 0 ? 'No orders here yet' : 'Nothing matches that search'}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{orders.length === 0
              ? 'Orders appear here after a buyer accepts a quote. Answering buyer leads quickly is how most orders start.'
              : 'Try a buyer name, a product, or the order number.'}</p>
            {orders.length === 0 && <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link to="/automation/lead-scoring"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">See buyer leads</Button></Link>
              <Link to="/automation/smart-inventory"><Button variant="outline">Add my stock</Button></Link>
            </div>}
          </CardContent>
        </Card>
        : visible.map(order => {
        const tracked = !!order.lines?.length;
        const open = ['pending', 'confirmed', 'processing'].includes(order.status);
        const canDispatch = ['confirmed', 'processing'].includes(order.status);
        const values = draft[order._id];
        const queued = !!sessionStorage.getItem(`ritzyard.fulfillment.${order._id}`);
        const partial = tracked && order.lines!.some(line => line.shippedQuantity > 0) && order.lines!.some(line => left(line) > 0);
        const pill = partial ? statusStyles.shipped : statusStyles[order.status];
        return <Card key={order._id} className="overflow-hidden border-white/60 bg-white/80 shadow-md backdrop-blur-xl transition-shadow hover:shadow-xl dark:bg-white/5 dark:border-white/10">
          <div className="h-1 w-full bg-gradient-to-r from-[#c1482b] via-primary to-secondary" />
          <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold">Order #{order._id.slice(-8)}</h2>
                <Badge variant="outline" className={`border ${pill}`}>{partial ? 'Part sent' : statusLabels[order.status] || order.status}</Badge>
              </div>
              <p className="mt-1 font-semibold text-primary">{order.productName}</p>
              <p className="text-sm text-muted-foreground">{order.customerName} · {order.customerPhone} · {order.deliveryAddress}</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold">₹{order.totalAmount.toLocaleString('en-IN')}</p>
              <p className="text-xs text-muted-foreground">{new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
              {order.trackingNumber && <p className="text-xs text-muted-foreground">Last transport: {order.trackingNumber}</p>}
            </div>
          </div>
          {!tracked && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{order.quantity} {order.unit} · This order was made before stock tracking. Please change your stock yourself on the My Stock page.</p>}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void fulfill(order, 'dispatch'); }} className="space-y-3">
            {order.lines?.map(line => <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3" key={line._id}>
              <div><strong>{line.productName}{line.sku && ` · ${line.sku}`}</strong>
                <p className="text-sm text-muted-foreground">You agreed {line.orderedQuantity}, sent {line.shippedQuantity}, cancelled {line.cancelledQuantity}, left to send <span className="font-semibold text-primary">{left(line)} {line.unit}</span></p></div>
              {canDispatch && left(line) > 0 && <label className="text-sm">How much are you sending now? ({line.unit})<Input type="number" min="0" max={left(line)} step="0.000001" className="mt-1"
                value={values?.quantities[line._id] || ''} onChange={e => { const value = e.target.value; updateDraft(order._id, current => ({ ...current, quantities: { ...current.quantities, [line._id]: value } })); }} /></label>}
            </div>)}
            {tracked && canDispatch && <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm">Transport / courier number<Input required maxLength={100} placeholder="Example: GJ01AB1234" className="mt-1" value={values?.tracking || ''} onChange={e => { const tracking = e.target.value; updateDraft(order._id, current => ({ ...current, tracking })); }} /></label>
              <Button type="submit" disabled={!!busy || queued} className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">I have sent it</Button>
            </div>}
          </form>
          <div className="flex flex-wrap gap-2">
            {queued && <Button variant="outline" disabled={!!busy} onClick={() => void fulfill(order, 'dispatch', true)}>Try saving again</Button>}
            {order.status === 'pending' && <Button disabled={!!busy || queued} onClick={() => void updateStatus(order, 'confirmed')} className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Yes, I will supply</Button>}
            {order.status === 'confirmed' && <Button variant="outline" disabled={!!busy || queued} className="border-primary/30 text-primary hover:bg-primary/5" onClick={() => void updateStatus(order, 'processing')}>I am preparing it</Button>}
            {!tracked && order.status === 'processing' && <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void updateStatus(order, 'shipped', values?.tracking.trim()); }}>
              <label className="text-sm">Transport / courier number<Input required maxLength={100} className="mt-1" value={values?.tracking || ''} onChange={e => { const tracking = e.target.value; updateDraft(order._id, current => ({ ...current, tracking })); }} /></label>
              <Button type="submit" disabled={!!busy} className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">I have sent it</Button>
            </form>}
            {order.status === 'shipped' && <Button disabled={!!busy || queued} onClick={() => void updateStatus(order, 'delivered')} className="bg-gradient-to-r from-green-600 to-emerald-500 text-white">Buyer received it</Button>}
            {open && <Button variant="ghost" disabled={!!busy || queued} className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10" onClick={() => setCancel(order._id)}>{tracked ? 'I cannot supply the rest' : 'Cancel this order'}</Button>}
          </div>
          {cancel === order._id && <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-500/10">
            <p className="mb-3 text-sm">{tracked ? 'We will release the stock you have not sent. Anything already sent stays sold.' : 'Cancel this old order? Your stock numbers will not change.'}</p>
            <Button variant="destructive" disabled={!!busy} onClick={() => tracked ? void fulfill(order, 'cancel-remaining') : void updateStatus(order, 'cancelled')}>Yes, cancel it</Button>
            <Button variant="ghost" disabled={!!busy} className="ml-2" onClick={() => setCancel(undefined)}>No, keep it</Button>
          </div>}
          </CardContent>
        </Card>;
      })}
    </div>
  </SupplierShell>;
}
