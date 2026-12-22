import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Boxes, ClipboardCheck, RefreshCw, Truck } from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import { Card, CardContent } from '@/pages/components/ui/card';
import { Input } from '@/pages/components/ui/input';

const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const api = base.endsWith('/api') ? base : `${base}/api`;
const units = ['bars', 'pcs', 'units', 'MT', 'kg', 'g', 'm', 'ft', 'sq ft', 'sq m', 'm³', 'L', 'bags', 'boxes', 'sheets', 'rolls', 'bundles'];
const inputStyle = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
// Plain words for a supplier who has never used warehouse software.
const movementLabels: Record<string, string> = {
  opening: 'First stock count', purchase: 'New stock came in', sale: 'Sold', return: 'Came back from buyer',
  damaged: 'Damaged', adjustment: 'I corrected the number', transfer: 'Moved to another place',
  reservation: 'Kept for an order', dispatch: 'Sent to buyer', release: 'Left free again',
};

interface Product { _id: string; name: string; category: string; status: string }
interface Movement {
  _id: string; type: string; reason: string; timestamp: string;
  previousQuantity: number; newQuantity: number; previousReserved?: number; newReserved?: number;
}
interface InventoryItem {
  _id: string; __v?: number; sku?: string; productId: Pick<Product, '_id' | 'name' | 'category'> | string | null;
  status: string; reconciledAt?: string;
  stock: { currentQuantity: number; reservedQuantity: number; availableQuantity: number; unit: string; reorderPoint: number };
  alerts: { lowStockAlert: boolean; outOfStockAlert: boolean };
  movements: Movement[];
}

async function request<T>(path: string, token: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options?.body && { 'Content-Type': 'application/json' }) } });
  const data = await response.json();
  if (!response.ok || data.success !== true) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data.data;
}
const productIdFor = (row: InventoryItem) => typeof row.productId === 'string' ? row.productId : row.productId?._id;

export default function SmartInventoryPage() {
  const token = localStorage.getItem('supplierToken');
  const [rows, setRows] = useState<InventoryItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState({ productId: '', sku: '', quantity: '', reorderPoint: '20', unit: 'units' });
  const [adjust, setAdjust] = useState<{ row: InventoryItem; quantity: string; reason: string; confirmLedger: boolean }>();
  const load = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const [inventory, catalog] = await Promise.all([
        request<InventoryItem[]>('/inventory', token), request<Product[]>('/products/my-products', token),
      ]);
      setRows(inventory);
      setProducts(catalog);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  async function saveOpening(e: FormEvent) {
    e.preventDefault();
    if (busy || !token || !opening.productId || opening.quantity === '' || opening.reorderPoint === '') return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/inventory', token, { method: 'POST', body: JSON.stringify({ productId: opening.productId, sku: opening.sku,
        stock: { currentQuantity: Number(opening.quantity), unit: opening.unit, reorderPoint: Number(opening.reorderPoint) } }) });
      setOpening({ productId: '', sku: '', quantity: '', reorderPoint: '20', unit: 'units' });
      await load(); setNotice('Stock saved.');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function saveAdjustment(e: FormEvent) {
    e.preventDefault();
    if (busy || !token || !adjust || adjust.quantity === '' || !adjust.reason.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/inventory/${adjust.row._id}/stock`, token, { method: 'PATCH', body: JSON.stringify({ type: 'adjustment',
        quantity: Number(adjust.quantity), reason: adjust.reason, revision: adjust.row.__v ?? 0,
        unit: adjust.row.stock.unit, confirmLedger: adjust.confirmLedger }) });
      setAdjust(undefined); await load(); setNotice('Stock updated.');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (!token) return <main className="p-8"><Link className="underline" to="/login">Sign in to see your stock</Link></main>;
  const inStockIds = new Set(rows.map(productIdFor));
  const eligible = products.filter(product => product.status === 'active' && !inStockIds.has(product._id));
  const nameFor = (row: InventoryItem) => typeof row.productId === 'object' && row.productId ? row.productId.name
    : products.find(product => product._id === productIdFor(row))?.name || 'Unavailable catalog product';
  const visible = rows.filter(row => `${nameFor(row)} ${row.sku || ''}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-8 md:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline" to="/products"><ArrowLeft className="h-4 w-4" /> Back to my products</Link>
            <h1 className="mt-2 text-3xl font-bold">My Stock</h1>
            <p className="text-muted-foreground">Tell us how much stock you really have. We keep it ready for buyers.</p>
          </div>
          <Button type="button" variant="outline" disabled={loading || busy} onClick={() => { setAdjust(undefined); setNotice(''); void load(); }}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
        </div>
        {error && <p role="alert" className="rounded-md border border-red-500/30 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        {notice && <p role="status" className="rounded-md border p-3 text-sm">{notice}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: Boxes, step: '1', title: 'Add your stock', text: 'Enter what you really have in your godown or warehouse.' },
            { icon: ClipboardCheck, step: '2', title: 'An order comes', text: 'We keep that stock aside for the buyer. No one else can take it.' },
            { icon: Truck, step: '3', title: 'You send it', text: 'Give the transport number and how much you sent. Stock updates itself.' },
          ].map(({ icon: Icon, step, title, text }) => <div className="flex gap-3 rounded-md border p-3" key={step}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
            <div><p className="text-sm font-semibold">{step}. {title}</p><p className="text-sm text-muted-foreground">{text}</p></div>
          </div>)}
        </div>
        {loading ? <p role="status">Loading your stock…</p> : <>
          <Card><CardContent className="space-y-4 pt-6">
            <h2 className="flex items-center gap-2 text-xl font-semibold"><Boxes className="h-5 w-5" /> Add stock for a product</h2>
            {eligible.length > 0 ? <form onSubmit={saveOpening} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <label>Which product?<select className={inputStyle} required value={opening.productId} onChange={e => setOpening({ ...opening, productId: e.target.value })}>
                  <option value="">Select your product</option>{eligible.map(product => <option key={product._id} value={product._id}>{product.name}</option>)}
                </select></label>
                <label>Item code (optional)<Input value={opening.sku} maxLength={100} placeholder="Example: CEMENT-50" onChange={e => setOpening({ ...opening, sku: e.target.value })} /><span className="block text-xs text-muted-foreground">Your own code. Leave empty if you do not use codes.</span></label>
                <label>How much do you have right now?<Input type="number" required min="0" max="1000000000" step="0.000001" placeholder="Example: 100" value={opening.quantity} onChange={e => setOpening({ ...opening, quantity: e.target.value })} /></label>
                <label>You count it in<select className={inputStyle} value={opening.unit} onChange={e => setOpening({ ...opening, unit: e.target.value })}>
                  {units.map(unit => <option key={unit}>{unit}</option>)}
                </select></label>
                <label>Warn me when it goes below<Input type="number" required min="0" max="1000000000" step="0.000001" value={opening.reorderPoint} onChange={e => setOpening({ ...opening, reorderPoint: e.target.value })} /><span className="block text-xs text-muted-foreground">You will see a "Low stock" warning.</span></label>
              </div>
              <Button disabled={busy} type="submit">Save stock</Button>
            </form> : <p className="text-sm text-muted-foreground">All your approved products already have a stock entry. To change a number, use "Your stock" below.</p>}
          </CardContent></Card>
          <section aria-labelledby="stock-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="stock-heading" className="text-xl font-semibold">Your stock ({rows.length})</h2>
              <Input aria-label="Search inventory" placeholder="Search your product" className="max-w-xs" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {rows.length === 0 ? <p className="text-muted-foreground">You have not added any stock yet. Use the box above to start.</p>
              : visible.length === 0 ? <p>Nothing matches that search.</p>
              : visible.map(row => <Card key={row._id}><CardContent className="space-y-4 pt-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="font-semibold">{nameFor(row)}</h3><p className="text-sm text-muted-foreground">Item code: {row.sku || 'Not added'}</p></div>
                  <span className="rounded-full border px-3 py-1 text-sm">{row.status === 'inactive' ? 'Not shown to buyers' : row.status === 'discontinued' ? 'Stopped selling'
                    : row.alerts.outOfStockAlert ? 'Stock over' : row.alerts.lowStockAlert ? 'Low stock' : 'In stock'}</span>
                </div>
                <dl className="grid gap-3 sm:grid-cols-4">
                  <div><dt>With me</dt><dd className="font-semibold">{row.stock.currentQuantity} {row.stock.unit}</dd></div>
                  <div><dt>Kept for orders</dt><dd className="font-semibold">{row.stock.reservedQuantity} {row.stock.unit}</dd><p className="text-xs text-muted-foreground">Ordered, not sent yet</p></div>
                  <div><dt>Ready to sell</dt><dd className="font-semibold">{row.stock.availableQuantity} {row.stock.unit}</dd></div>
                  <div><dt>Warn below</dt><dd className="font-semibold">{row.stock.reorderPoint} {row.stock.unit}</dd></div>
                </dl>
                {!row.reconciledAt && <p className="text-sm">Please count this stock yourself. When you update it below, tick "I have counted the stock myself". Until then no order can be made from it.</p>}
                {adjust?.row._id === row._id ? <form onSubmit={saveAdjustment} className="space-y-3 rounded-md border p-4">
                  <label className="block">Now I have ({row.stock.unit})<Input required type="number" min={row.stock.reservedQuantity} max="1000000000" step="0.000001"
                    value={adjust.quantity} onChange={e => setAdjust({ ...adjust, quantity: e.target.value })} /></label>
                  <label className="block">Why did it change?<Input required maxLength={500} placeholder="Example: New stock came in" value={adjust.reason} onChange={e => setAdjust({ ...adjust, reason: e.target.value })} /></label>
                  {!row.reconciledAt && <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={adjust.confirmLedger}
                    onChange={e => setAdjust({ ...adjust, confirmLedger: e.target.checked })} /> I have counted the stock myself.</label>}
                  <div className="flex gap-2"><Button type="submit" disabled={busy}>Save</Button>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => setAdjust(undefined)}>Cancel</Button></div>
                </form> : <Button type="button" variant="outline" disabled={busy} onClick={() => {
                  setError(''); setAdjust({ row, quantity: String(row.stock.currentQuantity), reason: '', confirmLedger: false });
                }}>Update stock</Button>}
                <details><summary className="cursor-pointer text-sm font-medium">What changed</summary>
                  {row.movements.length ? <ul className="mt-2 space-y-2 text-sm">{row.movements.map(movement => <li key={movement._id}>
                    <span>{movementLabels[movement.type] || movement.type}</span> · {new Date(movement.timestamp).toLocaleString()} · {movement.reason}<br />
                    With me: {movement.previousQuantity} → {movement.newQuantity}{movement.newReserved !== undefined && ` · Kept for orders: ${movement.previousReserved} → ${movement.newReserved}`}
                  </li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Nothing has changed yet.</p>}
                </details>
              </CardContent></Card>)}
          </section>
        </>}
      </div>
    </main>
  );
}
