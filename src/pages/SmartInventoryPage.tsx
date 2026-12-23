import { FormEvent, Fragment, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Boxes, ClipboardCheck, FileSpreadsheet, Layers, PackageOpen, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import { Badge } from '@/pages/components/ui/badge';
import { Card, CardContent } from '@/pages/components/ui/card';
import { Input } from '@/pages/components/ui/input';
import SupplierShell from './components/SupplierShell';

const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const api = base.endsWith('/api') ? base : `${base}/api`;
const units = ['bars', 'pcs', 'units', 'MT', 'kg', 'g', 'm', 'ft', 'sq ft', 'sq m', 'm³', 'L', 'bags', 'boxes', 'sheets', 'rolls', 'bundles'];
// Commonly used first, but the supplier may type anything: the words land in the stock ledger.
const reasons = ['New stock came in', 'Corrected my count', 'Sold stock', 'Damaged stock', 'Stock moved to another godown', 'Stock returned by a buyer'];
const inputStyle = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const cellInput = 'h-9 w-24 rounded-md border border-input bg-background px-2 text-sm';
const panel = 'rounded-3xl border border-white/60 bg-white/70 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5';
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

interface Editing {
  id: string; quantity: string; reason: string; confirmLedger: boolean;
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
  const [editing, setEditing] = useState<Editing>();
  const [historyFor, setHistoryFor] = useState('');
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

  function startEdit(row: InventoryItem) {
    setError(''); setHistoryFor('');
    setEditing({ id: row._id, quantity: String(row.stock.currentQuantity), reason: '', confirmLedger: false });
  }

  async function saveEdit() {
    const row = rows.find(item => item._id === editing?.id);
    if (!token || !row || !editing || busy) return;
    if (editing.quantity === '' || !editing.reason.trim()) { setError('Enter the number you have now and why it changed.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/inventory/${row._id}/stock`, token, { method: 'PATCH', body: JSON.stringify({ type: 'adjustment',
        quantity: Number(editing.quantity), reason: editing.reason.trim(), revision: row.__v ?? 0,
        unit: row.stock.unit, confirmLedger: editing.confirmLedger }) });
      setEditing(undefined); await load(); setNotice(`${row.stock.currentQuantity} → ${editing.quantity} ${row.stock.unit} saved.`);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (!token) return <SupplierShell>
    <Card className="mx-auto max-w-md border-white/60 bg-white/80 shadow-lg backdrop-blur-xl dark:bg-white/5">
      <CardContent className="space-y-4 p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Boxes className="h-7 w-7" /></span>
        <h1 className="type-section-title">Sign in to see your stock</h1>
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
      {/* What this page is, and the things you do most */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-primary">Inventory</p>
          <h1 className="type-page-title mt-1">My Stock</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Tell us how much stock you really have. Buyers only see the numbers you confirm here.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="border-primary/25 text-primary hover:bg-primary/5" disabled={loading || busy} onClick={() => { setEditing(undefined); setNotice(''); void load(); }}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
          <Link to="/automation/bulk-upload"><Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5">
            <FileSpreadsheet className="mr-2 h-4 w-4" /> Upload your list
          </Button></Link>
          <Link to="/orders"><Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5">My Orders</Button></Link>
        </div>
      </div>

      <div className="mt-6 space-y-6">
        {/* Anything that went wrong shows first, above the table */}
        {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        {notice && <p role="status" className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-700 dark:border-green-200/40 dark:bg-green-500/10 dark:text-green-300">{notice}</p>}

        {loading ? <div className="flex items-center justify-center gap-3 py-12">
          <div className="h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin"></div>
          <p className="text-sm text-muted-foreground">Loading your stock...</p>
        </div> : <>
          <section className={`${panel} p-5 sm:p-6`}>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Boxes className="h-4 w-4" /></span>
              <div>
                <h2 className="type-section-title">Add stock for a product</h2>
                <p className="text-sm text-muted-foreground">One entry per product. Change the number later in the table below.</p>
              </div>
            </div>
            <div className="mt-5">
              {eligible.length > 0 ? <form onSubmit={saveOpening} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="text-sm">Which product?<select className={inputStyle} required value={opening.productId} onChange={e => setOpening({ ...opening, productId: e.target.value })}>
                    <option value="">Select your product</option>{eligible.map(product => <option key={product._id} value={product._id}>{product.name}</option>)}
                  </select></label>
                  <label className="text-sm">Item code (optional)<Input value={opening.sku} maxLength={100} placeholder="Example: CEMENT-50" onChange={e => setOpening({ ...opening, sku: e.target.value })} /></label>
                  <label className="text-sm">How much do you have?<Input type="number" required min="0" max="1000000000" step="0.000001" placeholder="Example: 100" value={opening.quantity} onChange={e => setOpening({ ...opening, quantity: e.target.value })} /></label>
                  <label className="text-sm">You count it in<select className={inputStyle} value={opening.unit} onChange={e => setOpening({ ...opening, unit: e.target.value })}>
                    {units.map(unit => <option key={unit}>{unit}</option>)}
                  </select></label>
                  <label className="text-sm">Warn me below<Input type="number" required min="0" max="1000000000" step="0.000001" value={opening.reorderPoint} onChange={e => setOpening({ ...opening, reorderPoint: e.target.value })} /></label>
                </div>
                <Button disabled={busy} type="submit" className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Save stock</Button>
              </form> : <p className="rounded-2xl border border-white/60 bg-white/60 p-4 text-sm text-muted-foreground dark:border-white/10 dark:bg-white/5">All your approved products already have a stock entry. To change a number, press Edit in the table below.</p>}
            </div>
          </section>

          <section aria-labelledby="stock-heading" className={`${panel} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/60 p-5 dark:border-white/10">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><PackageOpen className="h-4 w-4" /></span>
                <div>
                  <h2 id="stock-heading" className="type-section-title">Your stock ({rows.length})</h2>
                  <p className="text-sm text-muted-foreground">{rows.length > 0 ? `${visible.length} of ${rows.length} shown. Press Edit to change a number.` : 'Nothing listed yet.'}</p>
                </div>
              </div>
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Search inventory" placeholder="Search your product" className="h-10 pl-9" value={search}
                  onChange={e => { setSearch(e.target.value); setEditing(undefined); setHistoryFor(''); }} />
              </div>
            </div>

            {rows.length === 0 ? <div className="p-5 sm:p-6"><div className="rounded-2xl border border-white/60 bg-white/60 px-4 py-10 text-center dark:border-white/10 dark:bg-white/5">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><Boxes className="h-5 w-5" /></span>
                <h3 className="type-section-title mt-3">You have not added any stock yet</h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Enter what you really have above, or upload your Excel or Tally list in one go.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Link to="/automation/bulk-upload"><Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5">Upload your list</Button></Link>
                  <Link to="/products/add"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Add a product</Button></Link>
                </div>
              </div></div>
            : visible.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nothing matches that search.</p>
            : <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Product</th>
                    <th className="px-4 py-2.5 font-semibold">With me</th>
                    <th className="px-4 py-2.5 font-semibold">Kept for orders</th>
                    <th className="px-4 py-2.5 font-semibold">Ready to sell</th>
                    <th className="px-4 py-2.5 font-semibold">Warn below</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(row => {
                    const draft = editing && editing.id === row._id ? editing : undefined;
                    return <Fragment key={row._id}>
                      <tr className="border-t border-white/60 dark:border-white/10">
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{nameFor(row)}</p>
                          <p className="text-xs text-muted-foreground">
                            {row.sku ? `Code: ${row.sku}` : 'No item code'}
                            {!row.reconciledAt && <span className="ml-1 text-amber-700 dark:text-amber-300">· count not confirmed</span>}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {draft ? <div className="flex items-center gap-2">
                            <Input autoFocus className={cellInput} type="number" min={row.stock.reservedQuantity} max="1000000000" step="0.000001"
                              value={draft.quantity} aria-label={`Stock in hand for ${nameFor(row)}`}
                              onChange={e => setEditing({ ...draft, quantity: e.target.value })}
                              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void saveEdit(); } if (e.key === 'Escape') setEditing(undefined); }} />
                            <span className="text-xs text-muted-foreground">{row.stock.unit}</span>
                          </div> : <span className="font-semibold text-foreground">{row.stock.currentQuantity} <span className="text-xs font-normal text-muted-foreground">{row.stock.unit}</span></span>}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{row.stock.reservedQuantity}</td>
                        <td className="px-4 py-3 font-medium text-primary">{row.stock.availableQuantity}</td>
                        <td className="px-4 py-3 text-muted-foreground">{row.stock.reorderPoint}</td>
                        <td className="px-4 py-3"><Badge variant="outline" className={`border whitespace-nowrap ${pillFor(row)}`}>{labelFor(row)}</Badge></td>
                        <td className="px-4 py-3">
                          {draft ? <div className="flex items-center justify-end gap-2">
                            <Button type="button" onClick={() => void saveEdit()} disabled={busy} className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                              {busy ? 'Saving' : 'Save'}</Button>
                            <Button type="button" variant="ghost" size="icon" aria-label="Cancel" disabled={busy} onClick={() => setEditing(undefined)}>
                              <X className="h-4 w-4" /></Button>
                          </div> : <div className="flex items-center justify-end gap-1">
                            <Button type="button" variant="outline" className="border-primary/25 text-primary hover:bg-primary/5" disabled={busy} onClick={() => startEdit(row)}>
                              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                            </Button>
                            {row.movements.length > 0 && <Button type="button" variant="ghost" size="sm" className="text-muted-foreground"
                              onClick={() => setHistoryFor(historyFor === row._id ? '' : row._id)}>
                              {historyFor === row._id ? 'Hide' : 'History'}
                            </Button>}
                          </div>}
                        </td>
                      </tr>
                      {/* Extra fields for the row being edited, on its own line under it. */}
                      {draft && <tr className="border-t border-dashed bg-muted/30 dark:bg-white/5">
                        <td colSpan={7} className="px-4 py-3">
                          <div className="flex flex-wrap items-end gap-4">
                            <label className="min-w-[260px] text-sm">Why did it change?
                              <Input list="stock-reasons" maxLength={500} className="mt-1" placeholder="Pick one or type your own"
                                value={draft.reason} onChange={e => setEditing({ ...draft, reason: e.target.value })} />
                            </label>
                            {!row.reconciledAt && <label className="flex items-center gap-2 pb-2.5 text-sm">
                              <input className="h-4 w-4 accent-[#c1482b]" type="checkbox" checked={draft.confirmLedger}
                                onChange={e => setEditing({ ...draft, confirmLedger: e.target.checked })} />
                              I have counted this stock myself
                            </label>}
                            {!row.reconciledAt && <p className="pb-2.5 text-xs text-amber-700 dark:text-amber-300">
                              Until this is ticked, no order can be filled from this stock.</p>}
                            {Number(draft.quantity) < row.stock.reservedQuantity && <p className="pb-2.5 text-xs text-red-600 dark:text-red-300">
                              You cannot enter less than the {row.stock.reservedQuantity} {row.stock.unit} already kept for orders.</p>}
                          </div>
                        </td>
                      </tr>}
                      {historyFor === row._id && !draft && <tr className="border-t border-dashed bg-muted/30 dark:bg-white/5">
                        <td colSpan={7} className="px-4 py-3">
                          <p className="text-xs font-semibold text-primary">What changed</p>
                          <ul className="mt-2 space-y-1.5 text-sm">
                            {row.movements.map(movement => <li key={movement._id} className="flex flex-wrap gap-x-2 gap-y-0.5 border-b border-dashed pb-1.5 last:border-0 last:pb-0">
                              <span className="font-medium">{movementLabels[movement.type] || movement.type}</span>
                              <span className="text-muted-foreground">{new Date(movement.timestamp).toLocaleString()}</span>
                              <span className="text-muted-foreground">{movement.reason}</span>
                              <span className="text-xs text-muted-foreground">· {movement.previousQuantity} → {movement.newQuantity} {row.stock.unit}</span>
                            </li>)}
                          </ul>
                        </td>
                      </tr>}
                    </Fragment>;
                  })}
                </tbody>
              </table>
              <datalist id="stock-reasons">{reasons.map(reason => <option key={reason} value={reason} />)}</datalist>
            </div>}
          </section>

          {/* Reading of the whole stock position, after the part where you act */}
          <section className={`${panel} p-5 sm:p-6`}>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Layers className="h-4 w-4" /></span>
              <div>
                <h2 className="type-section-title">At a glance</h2>
                <p className="text-sm text-muted-foreground">Where your {rows.length} stock {rows.length === 1 ? 'entry stands' : 'entries stand'} today.</p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Products with stock', value: rows.length, hint: 'Entries you have made', dot: 'bg-slate-400' },
                { label: 'Running low', value: runningLow, hint: 'Below your warn level', dot: 'bg-amber-500' },
                { label: 'Stock over', value: outOfStock, hint: 'Nothing left to sell', dot: 'bg-red-500' },
                { label: 'Kept for orders', value: keptAside, hint: 'Reserved, not sent yet', dot: 'bg-emerald-500' },
              ].map(tile => <div key={tile.label} className="rounded-2xl border border-white/60 bg-white/60 p-4 dark:border-white/10 dark:bg-white/5">
                <p className="type-label flex items-center gap-2 text-muted-foreground"><span className={`h-2 w-2 rounded-full ${tile.dot}`} />{tile.label}</p>
                <p className="type-stat mt-2">{tile.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
              </div>)}
            </div>
            {needCount > 0 && <p className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {needCount} of your stock {needCount === 1 ? 'entry needs' : 'entries need'} your own count. Press Edit on that row and tick "I have counted this stock myself" so orders can use it.
            </p>}
          </section>

          {/* Background reading, last */}
          <section className={`${panel} p-5 sm:p-6`}>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><ClipboardCheck className="h-4 w-4" /></span>
              <div>
                <h2 className="type-section-title">How stock works</h2>
                <p className="text-sm text-muted-foreground">Three steps, and buyers always see a real number.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                { step: '1', title: 'Add your stock', text: 'Enter what you really have in your godown or warehouse.' },
                { step: '2', title: 'An order comes', text: 'We keep that stock aside for the buyer. No one else can take it.' },
                { step: '3', title: 'You send it', text: 'Give the transport number and how much you sent. Stock updates itself.' },
              ].map(item => <div className="rounded-2xl border border-white/60 bg-white/60 p-4 dark:border-white/10 dark:bg-white/5" key={item.step}>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{item.step}</span>
                <p className="mt-3 text-sm font-semibold text-foreground">{item.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
              </div>)}
            </div>
          </section>
        </>}
      </div>
    </SupplierShell>
  );
}
