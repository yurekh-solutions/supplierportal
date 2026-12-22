import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Boxes, CheckCircle2, Download, FileSpreadsheet, Loader2,
  Sparkles, Trash2, UploadCloud,
} from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import { Badge } from '@/pages/components/ui/badge';
import { Card, CardContent } from '@/pages/components/ui/card';
import SupplierShell from './components/SupplierShell';
import { downloadTemplate, IMPORT_FIELDS, ImportField, parseListingFile, ParsedTable, rowToObject } from '@/lib/listingImport';

const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const api = base.endsWith('/api') ? base : `${base}/api`;
// Rows go over in small groups so the supplier sees progress and nothing times out.
const BATCH = 50;
const fieldStyle = 'h-10 w-full rounded-md border border-input bg-background px-2 text-sm';

interface Category { name: string; slug: string }
interface Summary {
  productsAdded: number; productsAlreadyThere: number; needsApproval: number;
  stockAdded: number; stockUpdated: number; stockUnchanged: number;
  errors: Array<{ row: number; name: string; error: string }>;
}
const emptySummary = (): Summary => ({ productsAdded: 0, productsAlreadyThere: 0, needsApproval: 0,
  stockAdded: 0, stockUpdated: 0, stockUnchanged: 0, errors: [] });

const tidy = (value: string) => value.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const dashed = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const isNumber = (value: string) => !value.trim() || /^-?[\d.,\s₹-]+$/.test(value.trim()) && /\d/.test(value);

// Columns the supplier sees in the preview. Everything else stays in the mapping.
const PREVIEW: Array<{ key: ImportField; label: string; wide?: boolean }> = [
  { key: 'name', label: 'Product', wide: true },
  { key: 'quantity', label: 'Qty' },
  { key: 'unit', label: 'Unit' },
  { key: 'price', label: 'Rate' },
  { key: 'reorderPoint', label: 'Warn below' },
];

export default function BulkListingPage() {
  const token = localStorage.getItem('supplierToken');
  const inputRef = useRef<HTMLInputElement>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [table, setTable] = useState<ParsedTable | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<ImportField, number>>>({});
  const [categoryChoice, setCategoryChoice] = useState<Record<number, string>>({});
  const [counted, setCounted] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState<'' | 'reading' | 'importing'>('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<Summary | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${api}/categories/public`)
      .then(response => response.json())
      .then(data => { if (active && data.success) setCategories(data.data); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const categorySlugFor = (value: string) => {
    const key = tidy(value);
    if (!key) return '';
    return categories.find(row => tidy(row.slug) === key || tidy(row.name) === key || dashed(row.name) === dashed(value))?.slug || '';
  };

  async function handleFile(file?: File | null) {
    if (!file || busy) return;
    setBusy('reading'); setError(''); setNotice(''); setResult(null);
    try {
      const parsed = await parseListingFile(file);
      setTable(parsed);
      setMapping(parsed.detected);
      setCategoryChoice({});
      const missing = IMPORT_FIELDS.filter(field => field.required && parsed.detected[field.key] === undefined);
      setNotice(missing.length
        ? `We read ${parsed.rows.length} rows. Point us at the ${missing.map(f => f.label.toLowerCase()).join(' and ')} column below, then add them.`
        : '');
    } catch (err) {
      setError((err as Error).message || 'We could not read that file. Please try another one.');
      setTable(null);
    } finally {
      setBusy('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    void handleFile(event.dataTransfer.files?.[0]);
  };

  const prepared = useMemo(() => {
    if (!table) return [];
    return table.rows.map((row, index) => {
      const item = rowToObject(row, mapping);
      const slug = categoryChoice[index] ?? categorySlugFor(item.category);
      const problems: string[] = [];
      if (!item.name.trim()) problems.push('no product name');
      if (!slug) problems.push('pick a category');
      if (!isNumber(item.quantity)) problems.push('quantity is not a number');
      if (!isNumber(item.price)) problems.push('price is not a number');
      return { index, item, slug, problems };
    });
  }, [table, mapping, categoryChoice, categories]);

  const ready = prepared.filter(row => !row.problems.length);
  const blocked = prepared.length - ready.length;

  async function importList() {
    if (!token || !ready.length || busy) return;
    setBusy('importing'); setError(''); setResult(null);
    const merged = emptySummary();
    const total = Math.ceil(ready.length / BATCH);
    setProgress({ done: 0, total });
    for (let start = 0; start < ready.length; start += BATCH) {
      const items = ready.slice(start, start + BATCH).map(row => ({ ...row.item, category: row.slug }));
      try {
        const response = await fetch(`${api}/products/bulk-import`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ countedMyself: counted, fileName: table?.fileName ?? '', items }),
        });
        const data = await response.json();
        if (!response.ok || data.success !== true) throw new Error(data.message || 'Your list was not saved. Please try again.');
        const part = data.data as Summary;
        merged.productsAdded += part.productsAdded; merged.productsAlreadyThere += part.productsAlreadyThere;
        merged.needsApproval += part.needsApproval; merged.stockAdded += part.stockAdded;
        merged.stockUpdated += part.stockUpdated; merged.stockUnchanged += part.stockUnchanged;
        merged.errors.push(...part.errors);
        setProgress({ done: Math.min(start + BATCH, ready.length), total: ready.length });
      } catch (err) {
        setError((err as Error).message || 'Your list was not saved. Please try again.');
        break;
      }
    }
    setResult(merged);
    setBusy('');
  }

  if (!token) return <SupplierShell>
    <Card className="mx-auto max-w-md border-white/60 bg-white/80 shadow-lg backdrop-blur-xl dark:bg-white/5">
      <CardContent className="space-y-4 p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><FileSpreadsheet className="h-7 w-7" /></span>
        <h1 className="text-xl font-bold">Sign in to upload your list</h1>
        <p className="text-sm text-muted-foreground">Send us your Excel or Tally stock list once, and your products and quantities fill in by themselves.</p>
        <Link to="/login"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Sign in</Button></Link>
      </CardContent>
    </Card>
  </SupplierShell>;

  return (
    <SupplierShell>
      <div className="space-y-6">
        <section className="relative overflow-hidden rounded-3xl border border-white/60 bg-white/70 shadow-lg backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#c1482b] via-primary to-secondary" />
          <div className="p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Bulk upload</p>
                <h1 className="mt-1 text-3xl font-bold sm:text-4xl">Your product list, in one go</h1>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                  Upload the Excel sheet or Tally export you already maintain. We read the rows, match the columns, and fill your products and stock here.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" onClick={() => void downloadTemplate()}>
                  <Download className="mr-2 h-4 w-4" /> Get the ready sheet
                </Button>
                <Link to="/automation/smart-inventory">
                  <Button variant="outline" className="border-primary/30 text-primary hover:bg-primary/5">My Stock</Button>
                </Link>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                { icon: UploadCloud, title: 'Pick your file', text: 'Excel, CSV, or anything you exported from Tally.' },
                { icon: Sparkles, title: 'We match the columns', text: 'You only correct what we guessed wrong.' },
                { icon: Boxes, title: 'Products and stock fill in', text: 'New items go for a quick check; numbers land in My Stock.' },
              ].map(({ icon: Icon, title, text }) => (
                <div className="relative overflow-hidden rounded-2xl border border-white/60 bg-white/70 p-4 shadow-sm backdrop-blur-xl dark:bg-white/5 dark:border-white/10" key={title}>
                  <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#c1482b] to-[#e05a38]" />
                  <div className="flex gap-3 pl-1">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
                    <div><p className="text-sm font-semibold">{title}</p><p className="text-sm text-muted-foreground">{text}</p></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        {notice && <p role="status" className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">{notice}</p>}

        {!table && (
          <div
            onDragOver={event => { event.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`rounded-3xl border-2 border-dashed p-8 text-center transition-colors sm:p-12 ${
              dragOver ? 'border-primary bg-primary/5' : 'border-primary/25 bg-white/70 dark:bg-white/5'}`}
          >
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv,.txt,.xml" className="hidden"
              onChange={(event: ChangeEvent<HTMLInputElement>) => void handleFile(event.target.files?.[0])} />
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#c1482b] to-[#e05a38] text-white shadow-lg">
              {busy === 'reading' ? <Loader2 className="h-7 w-7 animate-spin" /> : <UploadCloud className="h-7 w-7" />}
            </span>
            <h2 className="mt-4 text-xl font-bold">{busy === 'reading' ? 'Reading your file' : 'Drop your product list here'}</h2>
            <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
              Works with your own Excel sheet and with files exported from Tally. Nothing is added until you check the preview and press Add them.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button onClick={() => inputRef.current?.click()} disabled={busy === 'reading'}
                className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Choose a file
              </Button>
              <Button variant="outline" onClick={() => void downloadTemplate()}>
                <Download className="mr-2 h-4 w-4" /> Get the ready sheet
              </Button>
            </div>
            <details className="mx-auto mt-6 max-w-2xl text-left">
              <summary className="cursor-pointer text-sm font-semibold text-primary">Getting your numbers out of Tally</summary>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>In Tally, open Inventory &gt; Stock Summary (or your godown report).</li>
                <li>Press the Export button at the bottom and pick Excel or XML. Keep the items view.</li>
                <li>Upload that file here. We look for the item name, group, quantity in hand and rate.</li>
                <li>Do the same whenever your stock changes. Rows that already exist get their quantity refreshed, and stock kept for an order is never taken below what is reserved.</li>
              </ol>
              <p className="mt-3 text-sm text-muted-foreground">
                Tally runs on your own computer, so a website cannot read it live. If you want it to push stock here by itself, tell us and we will set up a small helper on your PC.
              </p>
            </details>
          </div>
        )}

        {table && (
          <>
            <Card className="border-white/60 bg-white/80 shadow-md backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300"><CheckCircle2 className="h-5 w-5" /></span>
                  <div>
                    <p className="text-sm font-semibold">{table.fileName}</p>
                    <p className="text-sm text-muted-foreground">
                      {table.rows.length} rows found{table.source !== 'spreadsheet' ? ` · read as a Tally ${table.source === 'tally-report' ? 'report export' : 'export'}` : ''}
                      {table.skippedRows ? ` · ${table.skippedRows} heading rows above your data were skipped` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => inputRef.current?.click()} disabled={busy === 'importing'}>Choose another file</Button>
                  <Button variant="ghost" onClick={() => { setTable(null); setMapping({}); setCategoryChoice({}); setResult(null); setError(''); setNotice(''); }}>
                    <Trash2 className="mr-2 h-4 w-4" /> Clear
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="border-white/60 bg-white/80 shadow-md backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
              <CardContent className="p-5 sm:p-6">
                <h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles className="h-5 w-5 text-primary" /> Which column is which?</h2>
                <p className="mt-1 text-sm text-muted-foreground">We already picked what we could. Change only the ones that look wrong.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {IMPORT_FIELDS.map(field => {
                    const chosen = mapping[field.key];
                    return <label className="space-y-1" key={field.key}>
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {field.label}
                        {field.required && <span className="text-red-500">*</span>}
                        {chosen !== undefined && <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />}
                      </span>
                      <select className={fieldStyle} value={chosen ?? ''}
                        onChange={event => setMapping({ ...mapping, [field.key]: event.target.value === '' ? undefined : Number(event.target.value) })}>
                        <option value="">Not in my file</option>
                        {table.headers.map((heading, index) => <option key={`${heading}-${index}`} value={index}>{heading}</option>)}
                      </select>
                      <span className="block text-[11px] text-muted-foreground">{field.hint}</span>
                    </label>;
                  })}
                </div>
              </CardContent>
            </Card>

            <Card className="border-white/60 bg-white/80 shadow-md backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold">Check before adding</h2>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300">{ready.length} ready</Badge>
                    {blocked > 0 && <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">{blocked} need a category</Badge>}
                    <span className="text-muted-foreground">Showing the first {Math.min(prepared.length, 100)} rows</span>
                  </div>
                </div>
                <div className="mt-4 overflow-x-auto rounded-2xl border border-white/60 dark:border-white/10">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-semibold">#</th>
                        {PREVIEW.map(column => <th className="px-3 py-2 font-semibold" key={column.key}>{column.label}</th>)}
                        <th className="px-3 py-2 font-semibold">Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prepared.slice(0, 100).map((row, position) => (
                        <tr className="border-t border-dashed" key={row.index}>
                          <td className="px-3 py-2 text-muted-foreground">{position + 1}</td>
                          {PREVIEW.map(column => <td className="px-3 py-2" key={column.key}>
                            {column.key === 'name'
                              ? <span className="font-medium text-primary">{row.item.name || <span className="text-muted-foreground">missing</span>}</span>
                              : row.item[column.key] || <span className="text-muted-foreground">—</span>}
                          </td>)}
                          <td className="px-3 py-2">
                            <select className={`${fieldStyle} min-w-[150px] ${row.slug ? '' : 'border-amber-400'}`} value={row.slug}
                              onChange={event => setCategoryChoice({ ...categoryChoice, [row.index]: event.target.value })}>
                              <option value="">Pick one</option>
                              {categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {blocked > 0 && <p className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Rows without a category will not be added. Buyers search by category, so pick the closest one for each.
                </p>}

                <label className="mt-4 flex items-start gap-3 rounded-2xl border border-white/60 bg-muted/30 p-3 text-sm dark:border-white/10">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#c1482b]" checked={counted} onChange={event => setCounted(event.target.checked)} />
                  <span>
                    <span className="font-semibold">I have counted this stock myself.</span>
                    <span className="block text-muted-foreground">Tick this only if the numbers match your godown. Unticked rows are saved but cannot be used for orders until you confirm the count in My Stock.</span>
                  </span>
                </label>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button onClick={() => void importList()} disabled={!ready.length || busy !== ''}
                    className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                    {busy === 'importing' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                    {busy === 'importing' ? `Adding ${progress.done} of ${progress.total}` : `Add ${ready.length} ${ready.length === 1 ? 'item' : 'items'}`}
                  </Button>
                  <p className="text-sm text-muted-foreground">Items already in your portal keep their place, and only their stock number is refreshed.</p>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {result && (
          <Card className="border-white/60 bg-white/80 shadow-md backdrop-blur-xl dark:bg-white/5 dark:border-white/10">
            <CardContent className="p-5 sm:p-6">
              <h2 className="text-lg font-bold">Done. Here is what happened.</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'New products added', value: result.productsAdded, tone: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30' },
                  { label: 'Already in your portal', value: result.productsAlreadyThere, tone: 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-500/10 dark:text-gray-300 dark:border-gray-500/30' },
                  { label: 'Stock numbers saved', value: result.stockAdded + result.stockUpdated, tone: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/30' },
                  { label: 'Rows not added', value: result.errors.length, tone: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30' },
                ].map(tile => <div key={tile.label} className={`rounded-2xl border p-4 ${tile.tone}`}>
                  <p className="text-xs font-semibold uppercase tracking-wide">{tile.label}</p>
                  <p className="mt-2 text-2xl font-bold">{tile.value}</p>
                </div>)}
              </div>
              {result.needsApproval > 0 && <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                {result.needsApproval} of these items are new, so our team checks them once before buyers see them. Your stock numbers are already saved and waiting.
              </p>}
              {result.errors.length > 0 && <ul className="mt-4 space-y-1 text-sm text-red-700 dark:text-red-300">
                {result.errors.slice(0, 12).map(row => <li key={`${row.row}-${row.name}`}>Row {row.row}{row.name ? ` · ${row.name}` : ''}: {row.error}</li>)}
                {result.errors.length > 12 && <li>And {result.errors.length - 12} more rows we could not add.</li>}
              </ul>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/automation/smart-inventory"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">See my stock</Button></Link>
                <Link to="/products"><Button variant="outline">See my products</Button></Link>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </SupplierShell>
  );
}
