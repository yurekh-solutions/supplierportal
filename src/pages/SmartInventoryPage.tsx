import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Boxes, ClipboardCheck, FileSpreadsheet, Inbox, Layers, PackageOpen, RefreshCw, Search, Truck } from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import { Badge } from '@/pages/components/ui/badge';
import { Card, CardContent } from '@/pages/components/ui/card';
import { Input } from '@/pages/components/ui/input';
import SupplierShell from './components/SupplierShell';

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
// Colour tells the supplier whether to act, before they read the words.
const pillFor = (row: InventoryItem) => {
  if (row.status === 'inactive') return 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-500/10 dark:text-gray-300 dark:border-gray-500/30';
  if (row.status === 'discontinued') return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30';
  if (row.alerts.outOfStockAlert) return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30';
  if (row.alerts.lowStockAlert) return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30';
  return 'bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/30';
};
const labelFor = (row: InventoryItem) => row.status === 'inactive' ? 'Not shown to buyers' : row.status === 'discontinued' ? 'Stopped selling'
  : row.alerts.outOfStockAlert ? 'Stock over' : row.alerts.lowStockAlert ? 'Low stock' : 'In stock';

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

  if (!token) return <SupplierShell>
    <Card className="mx-auto max-w-md border-white/60 bg-white/80 shadow-lg backdrop-blur-xl dark:bg-white/5">
      <CardContent className="space-y-4 p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Boxes className="h-7 w-7" /></span>
        <h1 className="text-xl font-bold">Sign in to see your stock</h1>
        <p className="text-sm text-muted-foreground">Keep your real stock numbers here so buyers see what you can actually send.</p>
        <Link to="/login"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Sign in</Button></Link>
      </CardContent>
    </Card>
  </SupplierShell>;
  const inStockIds = new Set(rows.map(productIdFor));
  const eligible = products.filter(product => product.status === 'active' && !inStockIds.has(product._id));
  const nameFor = (row: InventoryItem) => typeof row.productId === 'object' && row.productId ? row.productId.name
    : products.find(product => product._id === productIdFor(row))?.name || 'Unavailable catalog product';
  const visible = rows.filter(row => `${nameFor(row)} ${row.sku || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const outOfStock = rows.filter(row => row.alerts.outOfStockAlert).length;
  const runningLow = rows.filter(row => row.alerts.lowStockAlert && !row.alerts.outOfStockAlert).length;
  const keptAside = rows.filter(row => Number(row.stock.reservedQuantity) > 0).length;
  const needCount = rows.filter(row => !row.reconciledAt).length;

  return (
    <SupplierShell>
      <div className="space-y-6">
        {/* Stock at a glance */}
        <section className="relative overflow-hidden rounded-3xl border border-white/60 bg-white/70 shadow-lg backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#c1482b] via-primary to-secondary" />
          <div className="p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Inventory</p>
                <h1 className="mt-1 text-3xl font-bold sm:text-4xl">My Stock</h1>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Tell us how much stock you really have. We keep it ready for buyers.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" disabled={loading || busy} onClick={() => { setAdjust(undefined); setNotice(''); void load(); }}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Refresh
                </Button>
                <Link to="/automation/bulk-upload"><Button variant="outline" className="border-primary/30 text-primary hover:bg-primary/5">
                  <FileSpreadsheet className="mr-2 h-4 w-4" /> Upload your list
                </Button></Link>
                <Link to="/orders"><Button variant="outline" className="border-primary/30 text-primary hover:bg-primary/5">My Orders</Button></Link>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Products with stock', value: rows.length, icon: Layers, tone: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30' },
                { label: 'Running low', value: runningLow, icon: AlertTriangle, tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30' },
                { label: 'Stock over', value: outOfStock, icon: PackageOpen, tone: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30' },
                { label: 'Kept for orders', value: keptAside, icon: Inbox, tone: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/30' },
              ].map(tile => <div key={tile.label} className={`rounded-2xl border p-4 ${tile.tone}`}>
                <div className="flex items-center gap-2"><tile.icon className="h-4 w-4" /><p className="text-xs font-semibold uppercase tracking-wide">{tile.label}</p></div>
                <p className="mt-2 text-2xl font-bold">{tile.value}</p>
              </div>)}
            </div>
            {needCount > 0 && <p className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {needCount} of your stock {needCount === 1 ? 'entry needs' : 'entries need'} your own count. Update the number below and tick "I have counted the stock myself" so orders can use it.
            </p>}
          </div>
        </section>

        {/* How stock works, in three steps */}
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: Boxes, step: '1', title: 'Add your stock', text: 'Enter what you really have in your godown or warehouse.' },
            { icon: ClipboardCheck, step: '2', title: 'An order comes', text: 'We keep that stock aside for the buyer. No one else can take it.' },
            { icon: Truck, step: '3', title: 'You send it', text: 'Give the transport number and how much you sent. Stock updates itself.' },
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

        {loading ? <div className="space-y-3">
          <div className="h-56 animate-pulse rounded-3xl border border-white/60 bg-white/60 dark:bg-white/5" />
          <div className="h-40 animate-pulse rounded-3xl border border-white/60 bg-white/60 dark:bg-white/5" />
        </div> : <>
          <Card className="border-white/60 bg-white/80 shadow-md backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#c1482b] to-[#e05a38] text-white shadow-md"><Boxes className="h-5 w-5" /></span>
                <div><h2 className="text-lg font-bold sm:text-xl">Add stock for a product</h2>
                  <p className="text-sm text-muted-foreground">One entry per product. You can correct the number any time.</p></div>
              </div>
              {eligible.length > 0 ? <form onSubmit={saveOpening} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="text-sm">Which product?<select className={inputStyle} required value={opening.productId} onChange={e => setOpening({ ...opening, productId: e.target.value })}>
                    <option value="">Select your product</option>{eligible.map(product => <option key={product._id} value={product._id}>{product.name}</option>)}
                  </select></label>
                  <label className="text-sm">Item code (optional)<Input value={opening.sku} maxLength={100} placeholder="Example: CEMENT-50" onChange={e => setOpening({ ...opening, sku: e.target.value })} /><span className="block text-xs text-muted-foreground">Your own code. Leave empty if you do not use codes.</span></label>
                  <label className="text-sm">How much do you have right now?<Input type="number" required min="0" max="1000000000" step="0.000001" placeholder="Example: 100" value={opening.quantity} onChange={e => setOpening({ ...opening, quantity: e.target.value })} /></label>
                  <label className="text-sm">You count it in<select className={inputStyle} value={opening.unit} onChange={e => setOpening({ ...opening, unit: e.target.value })}>
                    {units.map(unit => <option key={unit}>{unit}</option>)}
                  </select></label>
                  <label className="text-sm">Warn me when it goes below<Input type="number" required min="0" max="1000000000" step="0.000001" value={opening.reorderPoint} onChange={e => setOpening({ ...opening, reorderPoint: e.target.value })} /><span className="block text-xs text-muted-foreground">You will see a "Low stock" warning.</span></label>
                </div>
                <Button disabled={busy} type="submit" className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Save stock</Button>
              </form> : <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">All your approved products already have a stock entry. To change a number, use "Your stock" below.</p>}
            </CardContent>
          </Card>

          <section aria-labelledby="stock-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 id="stock-heading" className="text-xl font-semibold">Your stock ({rows.length})</h2>
                {rows.length > 0 && <span className="text-sm text-muted-foreground">{visible.length} shown</span>}
              </div>
              <div className="relative w-full max-w-xs">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Search inventory" placeholder="Search your product" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
              </div>
            </div>
            {rows.length === 0 ? <Card className="border-white/60 bg-white/70 shadow-sm backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
              <CardContent className="p-10 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><PackageOpen className="h-7 w-7" /></span>
                <h3 className="mt-4 text-lg font-bold">You have not added any stock yet</h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Use the box above to enter what you really have. Buyers are more likely to enquire when your stock is up to date.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Link to="/products"><Button variant="outline">See my products</Button></Link>
                  <Link to="/products/add"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Add a product</Button></Link>
                </div>
              </CardContent>
            </Card>
              : visible.length === 0 ? <p className="rounded-2xl border border-white/60 bg-white/70 p-6 text-center text-sm text-muted-foreground backdrop-blur-xl dark:bg-white/5">Nothing matches that search.</p>
              : visible.map(row => <Card key={row._id} className="overflow-hidden border-white/60 bg-white/80 shadow-md backdrop-blur-xl transition-shadow hover:shadow-xl dark:bg-white/5 dark:border-white/10">
                <div className={`h-1 w-full ${row.alerts.outOfStockAlert ? 'bg-gradient-to-r from-red-500 to-orange-500' : row.alerts.lowStockAlert ? 'bg-gradient-to-r from-amber-500 to-orange-400' : 'bg-gradient-to-r from-[#c1482b] via-primary to-secondary'}`} />
                <CardContent className="space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="font-semibold">{nameFor(row)}</h3><p className="text-sm text-muted-foreground">Item code: {row.sku || 'Not added'}</p></div>
                  <Badge variant="outline" className={`border ${pillFor(row)}`}>{labelFor(row)}</Badge>
                </div>
                <dl className="grid gap-3 sm:grid-cols-4">
                  {[
                    { term: 'With me', value: `${row.stock.currentQuantity} ${row.stock.unit}`, note: 'Total you counted' },
                    { term: 'Kept for orders', value: `${row.stock.reservedQuantity} ${row.stock.unit}`, note: 'Ordered, not sent yet' },
                    { term: 'Ready to sell', value: `${row.stock.availableQuantity} ${row.stock.unit}`, note: 'Buyers can order this' },
                    { term: 'Warn below', value: `${row.stock.reorderPoint} ${row.stock.unit}`, note: 'You set this' },
                  ].map(cell => <div className="rounded-xl border bg-muted/30 p-3" key={cell.term}><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{cell.term}</dt>
                    <dd className="mt-1 text-lg font-bold">{cell.value}</dd><p className="text-xs text-muted-foreground">{cell.note}</p></div>)}
                </dl>
                {!row.reconciledAt && <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Please count this stock yourself. When you update it below, tick "I have counted the stock myself". Until then no order can be made from it.
                </p>}
                {adjust?.row._id === row._id ? <form onSubmit={saveAdjustment} className="space-y-3 rounded-xl border bg-muted/20 p-4">
                  <label className="block text-sm">Now I have ({row.stock.unit})<Input required type="number" min={row.stock.reservedQuantity} max="1000000000" step="0.000001" className="mt-1"
                    value={adjust.quantity} onChange={e => setAdjust({ ...adjust, quantity: e.target.value })} /></label>
                  <label className="block text-sm">Why did it change?<Input required maxLength={500} placeholder="Example: New stock came in" className="mt-1" value={adjust.reason} onChange={e => setAdjust({ ...adjust, reason: e.target.value })} /></label>
                  {!row.reconciledAt && <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={adjust.confirmLedger}
                    onChange={e => setAdjust({ ...adjust, confirmLedger: e.target.checked })} /> I have counted the stock myself.</label>}
                  <div className="flex gap-2"><Button type="submit" disabled={busy} className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Save</Button>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => setAdjust(undefined)}>Cancel</Button></div>
                </form> : <Button type="button" variant="outline" disabled={busy} className="border-primary/30 text-primary hover:bg-primary/5" onClick={() => {
                  setError(''); setAdjust({ row, quantity: String(row.stock.currentQuantity), reason: '', confirmLedger: false });
                }}>Update stock</Button>}
                <details className="rounded-xl border bg-muted/20 p-3">
                  <summary className="cursor-pointer text-sm font-medium">What changed</summary>
                  {row.movements.length ? <ul className="mt-2 space-y-2 text-sm">{row.movements.map(movement => <li key={movement._id} className="border-b border-dashed pb-2 last:border-0 last:pb-0">
                    <span className="font-medium">{movementLabels[movement.type] || movement.type}</span> · {new Date(movement.timestamp).toLocaleString()} · {movement.reason}<br />
                    With me: {movement.previousQuantity} → {movement.newQuantity}{movement.newReserved !== undefined && ` · Kept for orders: ${movement.previousReserved} → ${movement.newReserved}`}
                  </li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Nothing has changed yet.</p>}
                </details>
                </CardContent>
              </Card>)}
          </section>
        </>}
      </div>
    </SupplierShell>
  );
}
