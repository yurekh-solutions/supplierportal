import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Boxes, CheckCircle2, Download, FileSpreadsheet, Loader2,
  Trash2, UploadCloud,
} from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import { Badge } from '@/pages/components/ui/badge';
import SupplierShell from './components/SupplierShell';
import { downloadTemplate, IMPORT_FIELDS, ImportField, parseListingFile, ParsedTable, rowToObject } from '@/lib/listingImport';

const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const api = base.endsWith('/api') ? base : `${base}/api`;
// Rows go over in small groups so the supplier sees progress and nothing times out.
const BATCH = 50;
const fieldStyle = 'h-10 w-full rounded-md border border-input bg-background px-2 text-sm';
const panel = 'rounded-3xl border border-white/60 bg-white/70 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5';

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
// Words that appear in almost every group name and tell us nothing on their own.
const GENERIC = new Set(['goods', 'items', 'trading', 'products', 'and', 'the', 'other', 'misc']);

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
  const [fallbackCategory, setFallbackCategory] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);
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

  // A supplier should be able to upload and press Add without deciding anything first, so
  // unmatched rows get a starting category they can see and change rather than being dropped.
  useEffect(() => {
    if (!fallbackCategory && categories.length) setFallbackCategory(categories[0].slug);
  }, [categories, fallbackCategory]);

  // A Tally group is rarely worded like our category list, so an exact miss falls back to
  // shared words before we ask the supplier to decide anything.
  const matchCategory = (value: string) => {
    const key = tidy(value);
    if (!key) return '';
    const exact = categories.find(row => tidy(row.slug) === key || tidy(row.name) === key || dashed(row.name) === dashed(value));
    if (exact) return exact.slug;
    const words = key.split(' ').filter(word => word.length > 2 && !GENERIC.has(word));
    let best: { slug: string; hits: number } | undefined;
    categories.forEach(row => {
      const hay = `${tidy(row.name)} ${tidy(row.slug)}`;
      const hits = words.filter(word => hay.includes(word)).length;
      if (hits && (!best || hits > best.hits)) best = { slug: row.slug, hits };
    });
    return best?.slug ?? '';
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
        ? `We read ${parsed.rows.length} rows from ${parsed.fileName}. Open "Which column is which" below and point us at the ${missing.map(f => f.label.toLowerCase()).join(' and ')} column.`
        : `We read ${parsed.rows.length} rows from ${parsed.fileName}. Check the list below and press Add.`);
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
      const guessed = categoryChoice[index] ?? matchCategory(item.category);
      // Rather than blocking the row, an unknown group takes the category set for the whole
      // list. The supplier still sees it marked, and can change just that row.
      const usedFallback = !guessed && !!fallbackCategory;
      const slug = guessed || (usedFallback ? fallbackCategory : '');
      const problems: string[] = [];
      if (!item.name.trim()) problems.push('no product name');
      if (!slug) problems.push('no category');
      if (!isNumber(item.quantity)) problems.push('quantity is not a number');
      if (!isNumber(item.price)) problems.push('price is not a number');
      return { index, item, slug, guessed: !!guessed, usedFallback, problems };
    });
  }, [table, mapping, categoryChoice, categories, fallbackCategory]);

  const ready = prepared.filter(row => !row.problems.length);
  const blocked = prepared.length - ready.length;
  const assumed = prepared.filter(row => row.usedFallback).length;
  const shown = onlyProblems ? prepared.filter(row => row.problems.length) : prepared;

  async function importList() {
    if (!token || !ready.length || busy) return;
    setBusy('importing'); setError(''); setResult(null);
    const merged = emptySummary();
    setProgress({ done: 0, total: ready.length });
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
    <div className={`${panel} mx-auto max-w-md p-8 text-center`}>
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><FileSpreadsheet className="h-6 w-6" /></span>
      <h1 className="type-section-title mt-4">Sign in to upload your list</h1>
      <p className="mt-2 text-sm text-muted-foreground">Send us your Excel or Tally stock list once, and your products and quantities fill in by themselves.</p>
      <Link to="/login" className="mt-5 inline-block"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">Sign in</Button></Link>
    </div>
  </SupplierShell>;

  const missingRequired = table
    ? IMPORT_FIELDS.filter(field => field.required && mapping[field.key] === undefined)
    : [];

  return (
    <SupplierShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold text-primary">Bulk upload</p>
          <h1 className="type-page-title mt-1">Your product list, in one go</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Upload the Excel sheet or Tally export you already maintain. We read the rows, match the columns, and fill your products and stock here.
          </p>
        </div>

        {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        {notice && !error && <p role="status" className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">{notice}</p>}

        {!categories.length && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            Our category list did not load, so items cannot be placed yet. Reload this page, or tell us and we will add the categories from the admin side.
          </p>
        )}

        {!table ? (
          <div
            onDragOver={event => { event.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`${panel} p-8 text-center sm:p-10 ${dragOver ? 'border-primary bg-primary/5' : ''}`}
          >
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv,.txt,.xml" className="hidden"
              onChange={(event: ChangeEvent<HTMLInputElement>) => void handleFile(event.target.files?.[0])} />
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              {busy === 'reading' ? <Loader2 className="h-6 w-6 animate-spin" /> : <UploadCloud className="h-6 w-6" />}
            </span>
            <h2 className="type-section-title mt-4">{busy === 'reading' ? 'Reading your file' : 'Drop your product list here'}</h2>
            <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
              Your own Excel sheet, a CSV, or anything exported from Tally. Nothing is added until you check the preview and press Add.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Button onClick={() => inputRef.current?.click()} disabled={busy === 'reading'}
                className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Choose a file
              </Button>
              <Button type="button" variant="outline" className="border-primary/25 text-primary hover:bg-primary/5" onClick={() => void downloadTemplate()}>
                <Download className="mr-2 h-4 w-4" /> Get the ready sheet
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className={`${panel} p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><CheckCircle2 className="h-4 w-4" /></span>
                  <div>
                    <p className="text-sm font-semibold">{table.fileName}</p>
                    <p className="text-sm text-muted-foreground">
                      {table.rows.length} rows found{table.source !== 'spreadsheet' ? ' · read as a Tally export' : ''}
                      {table.skippedRows ? ` · ${table.skippedRows} heading rows above your data were skipped` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5" onClick={() => inputRef.current?.click()} disabled={busy === 'importing'}>Use another file</Button>
                  <Button variant="ghost" onClick={() => { setTable(null); setMapping({}); setCategoryChoice({}); setResult(null); setError(''); setNotice(''); }}>
                    <Trash2 className="mr-2 h-4 w-4" /> Clear
                  </Button>
                </div>
              </div>
              {/* The input stays mounted so "Use another file" works without a second ref. */}
              <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv,.txt,.xml" className="hidden"
                onChange={(event: ChangeEvent<HTMLInputElement>) => void handleFile(event.target.files?.[0])} />
            </div>

            <div className={`${panel} p-5 sm:p-6`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="type-section-title">Ready to add</h2>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300">{ready.length} ready</Badge>
                  {blocked > 0 && <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">{blocked} to fix</Badge>}
                </div>
              </div>

              {assumed > 0 && (
                <p className="mt-3 flex items-start gap-2 rounded-2xl border border-white/60 bg-muted/40 p-3 text-sm text-muted-foreground dark:border-white/10">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>
                    {assumed} rows had a group we could not match, so they take the category you set here. Change a single row in the list below if needed.
                  </span>
                </p>
              )}
              {blocked > 0 && (
                <p className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{blocked} rows still have a problem marked in red below. Fix them or untick them by leaving them out; the rest will be added.</span>
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="min-w-[220px] space-y-1">
                  <span className="block text-xs font-semibold text-primary">Category for rows we cannot match</span>
                  <select className={fieldStyle} value={fallbackCategory} onChange={event => setFallbackCategory(event.target.value)}>
                    <option value="">Leave them out</option>
                    {categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2 pb-2.5 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[#c1482b]" checked={onlyProblems} onChange={event => setOnlyProblems(event.target.checked)} />
                  Show only rows that need a look
                </label>
                {missingRequired.length > 0 && (
                  <p className="pb-2.5 text-sm text-amber-700 dark:text-amber-300">
                    We still need the {missingRequired.map(field => field.label.toLowerCase()).join(' and ')} column.
                  </p>
                )}
              </div>

              <div className="mt-4 overflow-x-auto rounded-2xl border border-white/60 dark:border-white/10">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      {PREVIEW.map(column => <th className="px-3 py-2 font-semibold" key={column.key}>{column.label}</th>)}
                      <th className="px-3 py-2 font-semibold">Category</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.slice(0, 100).map((row, position) => (
                      <tr className="border-t border-dashed" key={row.index}>
                        <td className="px-3 py-2 text-muted-foreground">{position + 1}</td>
                        {PREVIEW.map(column => <td className="px-3 py-2" key={column.key}>
                          {column.key === 'name'
                            ? <span className="font-medium text-primary">{row.item.name || <span className="text-amber-600">missing</span>}</span>
                            : row.item[column.key] || <span className="text-muted-foreground">—</span>}
                        </td>)}
                        <td className="px-3 py-2">
                          <select className={`${fieldStyle} min-w-[170px] ${row.problems.length ? 'border-amber-400' : ''}`} value={row.slug}
                            onChange={event => setCategoryChoice({ ...categoryChoice, [row.index]: event.target.value })}>
                            <option value="">Pick one</option>
                            {categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}
                          </select>
                          <span className="mt-1 block text-[11px] text-muted-foreground">
                            {row.problems.length
                              ? <span className="text-amber-700 dark:text-amber-300">{row.problems.join(' · ')}</span>
                              : row.usedFallback ? 'from your default category' : row.guessed ? 'matched from your file' : ''}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!shown.length && <p className="p-5 text-sm text-muted-foreground">No rows left to show. Untick the filter to see the whole list.</p>}
              </div>
              {prepared.length > 100 && (
                <p className="mt-2 text-sm text-muted-foreground">Showing the first 100 of {prepared.length} rows. All {ready.length} ready rows are added, not only these 100.</p>
              )}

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
                  {busy === 'importing' ? `Adding ${progress.done} of ${progress.total} rows` : `Add ${ready.length} ${ready.length === 1 ? 'item' : 'items'}`}
                </Button>
                <p className="text-sm text-muted-foreground">Items already in your portal keep their place, and only their stock number is refreshed.</p>
              </div>
            </div>

            <details className={`${panel} p-5 sm:p-6`}>
              <summary className="cursor-pointer text-sm font-semibold text-primary">Which column is which?</summary>
              <p className="mt-1 text-sm text-muted-foreground">We already picked what we could. Change only the ones that look wrong.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {IMPORT_FIELDS.map(field => {
                  const chosen = mapping[field.key];
                  return <label className="space-y-1" key={field.key}>
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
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
            </details>

            {result && (
              <div className={`${panel} p-5 sm:p-6`}>
                <h2 className="type-section-title">Done. Here is what happened.</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: 'New products added', value: result.productsAdded },
                    { label: 'Already in your portal', value: result.productsAlreadyThere },
                    { label: 'Stock numbers saved', value: result.stockAdded + result.stockUpdated },
                    { label: 'Rows not added', value: result.errors.length },
                  ].map(tile => <div className="rounded-2xl border border-white/60 bg-white/60 p-4 dark:bg-white/5 dark:border-white/10" key={tile.label}>
                    <p className="text-xs font-semibold text-muted-foreground">{tile.label}</p>
                    <p className="type-stat mt-2">{tile.value}</p>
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
                  <Link to="/products"><Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5">See my products</Button></Link>
                </div>
              </div>
            )}
          </>
        )}

        {/* Background reading, after the part where you act. */}
        <div className={`${panel} p-5 sm:p-6`}>
          <h2 className="type-section-title">How it works</h2>
          <ol className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              { icon: UploadCloud, title: 'Pick your file', text: 'Excel, CSV, or anything you exported from Tally.' },
              { icon: CheckCircle2, title: 'We match the columns', text: 'You only correct what we guessed wrong.' },
              { icon: Boxes, title: 'Products and stock fill in', text: 'New items go for a quick check; numbers land in My Stock.' },
            ].map(({ icon: Icon, title, text }, index) => (
              <li className="rounded-2xl border border-white/60 bg-white/60 p-4 dark:bg-white/5 dark:border-white/10" key={title}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
                <p className="mt-3 text-sm font-semibold">{index + 1}. {title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
          <details className="mt-4">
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
      </div>
    </SupplierShell>
  );
}
