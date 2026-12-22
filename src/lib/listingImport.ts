/**
 * Turns a supplier's own Excel / CSV / Tally export into rows the portal understands.
 * Parsing happens here in the browser so their file never sits on a server, and the
 * portal only posts clean rows to /products/bulk-import.
 */

export type ImportField =
  | 'name' | 'category' | 'subcategory' | 'quantity' | 'unit' | 'price' | 'costPrice'
  | 'reorderPoint' | 'minimumOrder' | 'sku' | 'brand' | 'grade' | 'description';

export interface ImportFieldDef {
  key: ImportField;
  label: string;
  hint: string;
  /** Words we look for in their column headings, best match first. */
  aliases: string[];
  required?: boolean;
}

export const IMPORT_FIELDS: ImportFieldDef[] = [
  { key: 'name', label: 'Product name', hint: 'What the buyer should see', required: true,
    aliases: ['product name', 'item name', 'item', 'name of item', 'product', 'material', 'part name', 'name'] },
  { key: 'category', label: 'Category', hint: 'Decides which buyers find it', required: true,
    aliases: ['category', 'group', 'item group', 'stock group', 'type', 'section'] },
  { key: 'quantity', label: 'Quantity you have', hint: 'How much is ready in your godown',
    aliases: ['closing balance', 'opening balance', 'in hand qty', 'available stock', 'stock qty', 'balance qty', 'quantity', 'qty', 'in stock', 'stock', 'closing qty', 'opening qty'] },
  { key: 'unit', label: 'Unit', hint: 'pcs, kg, MT, feet, bags...',
    aliases: ['unit', 'uom', 'unit of measure', 'base unit', 'per'] },
  { key: 'price', label: 'Selling price', hint: 'Your rate per unit',
    aliases: ['selling price', 'sale rate', 'rate of sale', 'sales rate', 'selling rate', 'price', 'rate', 'mrp', 'amount per unit'] },
  { key: 'costPrice', label: 'Your cost', hint: 'What you paid, stays private',
    aliases: ['cost price', 'purchase price', 'buying rate', 'cost rate', 'cost'] },
  { key: 'reorderPoint', label: 'Warn me below', hint: 'Stock number that should alert you',
    aliases: ['reorder point', 'reorder level', 'minimum stock', 'alert level', 'low stock level', 'low stock alert', 'warning level', 'min level'] },
  { key: 'minimumOrder', label: 'Minimum order', hint: 'Smallest quantity a buyer can ask for',
    aliases: ['minimum order', 'moq', 'min order qty', 'order quantity', 'min qty'] },
  { key: 'sku', label: 'Item code', hint: 'Your own code or HSN',
    aliases: ['item code', 'product code', 'sku', 'code', 'hsn', 'hsn code', 'item id', 'part no', 'article no'] },
  { key: 'brand', label: 'Brand', hint: 'Maker of the item',
    aliases: ['brand', 'make', 'manufacturer', 'company', 'supplier brand'] },
  { key: 'grade', label: 'Grade', hint: 'BWP, Fe500, 304 and so on',
    aliases: ['grade', 'quality', 'specification', 'size', 'thickness'] },
  { key: 'subcategory', label: 'Sub category', hint: 'Optional, helps buyers narrow down',
    aliases: ['sub category', 'subcategory', 'sub group', 'child group'] },
  { key: 'description', label: 'Description', hint: 'Leave blank and we write a simple one',
    aliases: ['description', 'details', 'remarks', 'item details', 'notes'] },
];

export interface ParsedTable {
  fileName: string;
  source: 'spreadsheet' | 'tally-xml' | 'tally-report';
  headers: string[];
  rows: string[][];
  /** Field -> column index we guessed. The supplier can correct any of these. */
  detected: Partial<Record<ImportField, number>>;
  /** Rows above the headings that we skipped, so the supplier knows nothing was lost. */
  skippedRows: number;
}

const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const stripHtml = (value: string) => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
const cell = (value: unknown) => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toLocaleDateString();
  return String(value).trim();
};

const FOOTER_ROW = /^(grand\s+total|total|net\s+total|page\s+\d+|no\.?\s*of\s*items|prepared by|signature)\b/i;

/** Best field for a heading, or the field that heading clearly belongs to. */
const matchField = (heading: string): ImportField | undefined => {
  const value = clean(heading);
  if (!value) return undefined;
  for (const field of IMPORT_FIELDS) {
    // Our own template headings must read back too, so the label counts as an alias.
    if (clean(field.label) === value || field.aliases.some(alias => clean(alias) === value)) return field.key;
  }
  // "Minimum Order Qty" reads as both a quantity and a minimum order, so the longest
  // wording wins instead of whichever field happens to be listed first.
  let best: { field: ImportField; length: number } | undefined;
  for (const field of IMPORT_FIELDS) {
    const alias = field.aliases.map(clean).find(key => key && (value.startsWith(key) || value.endsWith(key)));
    if (alias && (!best || alias.length > best.length)) best = { field: field.key, length: alias.length };
  }
  return best?.field;
};

/** Finds the real heading row: Tally puts the company name and date above it. */
const findHeaderRow = (matrix: string[][]): number => {
  let best = 0;
  let bestScore = -1;
  matrix.slice(0, 15).forEach((row, index) => {
    const hits = row.filter(head => matchField(head)).length;
    const filled = row.filter(Boolean).length;
    const score = Math.min(hits, 8) * 10 + Math.min(filled, 8);
    if (hits >= 2 && score > bestScore) { bestScore = score; best = index; }
  });
  return bestScore < 0 ? 0 : best;
};

const detectColumns = (headers: string[]): Partial<Record<ImportField, number>> => {
  const detected: Partial<Record<ImportField, number>> = {};
  headers.forEach((heading, index) => {
    const field = matchField(heading);
    if (field && detected[field] === undefined) detected[field] = index;
  });
  return detected;
};

const readSpreadsheet = async (buffer: ArrayBuffer): Promise<string[][]> => {
  const XLSX = await import('xlsx');
  const book = XLSX.read(buffer, { type: 'array', cellDates: false });
  const name = book.SheetNames.find(sheet => {
    const info = (book.Sheets[sheet] as { '! visibility'?: number })?.['! visibility'];
    return !info;
  }) ?? book.SheetNames[0];
  if (!name) return [];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, blankrows: false, defval: '' });
  return matrix.map(row => Array.isArray(row) ? row.map(cell) : [cell(row)]);
};

/** Some systems save an HTML table with an .xls name; Tally does this often. */
const readHtmlTable = (markup: string): string[][] => {
  const table = new DOMParser().parseFromString(markup, 'text/html').querySelector('table');
  if (!table) return [];
  return Array.from(table.querySelectorAll('tr')).map(tr =>
    Array.from(tr.querySelectorAll('td,th')).map(td => stripHtml(td.textContent || '')));
};

/** Tally's own XML export: one <STOCKITEM> per item, values in attributes or child tags. */
const readTallyXml = (markup: string): { records: Record<string, string>[]; report: boolean } => {
  const doc = new DOMParser().parseFromString(markup, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This XML file could not be read. Please export it from Tally again.');
  const wanted = Array.from(doc.getElementsByTagName('*'))
    .filter(node => node.tagName.toUpperCase() === 'STOCKITEM');
  const records: Record<string, string>[] = [];
  wanted.forEach(node => {
    const record: Record<string, string> = {};
    const put = (key: string, value: string) => {
      const field = TALLY_FIELDS[clean(key)];
      if (!field || !value) return;
      // A report gives both an opening and a closing balance; the closing one is today's stock.
      if (field === 'quantity' && record.quantity && /opening/i.test(key)) return;
      record[field] = value;
    };
    Array.from(node.attributes).forEach(attr => put(attr.name, stripHtml(attr.value)));
    Array.from(node.children).forEach(child => {
      const direct = stripHtml(child.textContent || '');
      if (direct) put(child.tagName, direct);
      else Array.from(child.children).forEach(inner => put(inner.tagName, stripHtml(inner.textContent || '')));
    });
    if (record.name) records.push(record);
  });
  if (records.length) return { records, report: false };
  // Older report exports wrap values in <Row><Coll name="..."> pairs.
  const rows: Record<string, string>[] = [];
  Array.from(doc.getElementsByTagName('*')).filter(node => node.tagName.toUpperCase() === 'ROW').forEach(row => {
    const record: Record<string, string> = {};
    Array.from(row.children).forEach(coll => {
      const key = coll.getAttribute('name') || coll.getAttribute('COLLNAME') || '';
      const value = coll.textContent || '';
      const mapped = TALLY_FIELDS[clean(key)];
      if (mapped && value) record[mapped] = stripHtml(value);
    });
    if (record.name) rows.push(record);
  });
  return { records: rows, report: true };
};

const TALLY_FIELDS: Record<string, ImportField> = {
  name: 'name', itemname: 'name', productname: 'name',
  parent: 'category', category: 'category', group: 'category', stockgroup: 'category', itemgroup: 'category',
  subcategory: 'subcategory', subgroup: 'subcategory',
  openingbalance: 'quantity', closingbalance: 'quantity', openingqty: 'quantity', closingqty: 'quantity',
  inhandqty: 'quantity', availableqty: 'quantity', quantity: 'quantity', qty: 'quantity', instock: 'quantity',
  unit: 'unit', uom: 'unit', unitofmeasure: 'unit', baseunit: 'unit',
  rate: 'price', price: 'price', sellingprice: 'price', salerate: 'price', splerate: 'price', mrp: 'price',
  costprice: 'costPrice', cost: 'costPrice', purchaseprice: 'costPrice', comprate: 'costPrice',
  reorderpoint: 'reorderPoint', reorderlevel: 'reorderPoint', minimumlevel: 'reorderPoint',
  minimumorder: 'minimumOrder', moq: 'minimumOrder',
  sku: 'sku', code: 'sku', itemcode: 'sku', hsn: 'sku', hsndescription: 'sku',
  brand: 'brand', make: 'brand', grade: 'grade', quality: 'grade',
  description: 'description', itemdetails: 'description',
};

const toMatrix = (records: Record<string, string>[]) => {
  const headers: string[] = [];
  records.forEach(record => Object.keys(record).forEach(key => {
    if (!headers.includes(key)) headers.push(key);
  }));
  const ordered = IMPORT_FIELDS.filter(field => headers.includes(field.key)).map(field => field.key);
  const extras = headers.filter(key => !ordered.includes(key as ImportField));
  const finalHeaders = [...ordered, ...extras];
  return {
    headers: finalHeaders.map(key => IMPORT_FIELDS.find(field => field.key === key)?.label ?? key),
    rows: records.map(record => finalHeaders.map(key => record[key] ?? '')),
  };
};

const looksLikeXml = (head: string) => head.includes('<tallydata') || head.includes('<?xml') || head.includes('<tallymessage');
const looksLikeHtml = (head: string) => head.includes('<html') || head.includes('<table');

// A real workbook begins with a zip or OLE2 signature. SheetJS saves .xlsx uncompressed, so
// the stored xml parts put a literal "<?xml" near the start of every workbook we make.
const looksLikeWorkbook = (bytes: Uint8Array) =>
  (bytes[0] === 0x50 && bytes[1] === 0x4b) ||
  (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);

export async function parseListingFile(file: File): Promise<ParsedTable> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 1024)).toLowerCase().trim();
  const workbook = looksLikeWorkbook(bytes);

  if (!workbook && (file.name.toLowerCase().endsWith('.xml') || looksLikeXml(head))) {
    const markup = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const { records, report } = readTallyXml(markup);
    if (!records.length) {
      throw new Error('We could not find any stock items in this XML. In Tally, open your stock report, then Export the items view and upload that file.');
    }
    const matrix = toMatrix(records);
    return { fileName: file.name, source: report ? 'tally-report' : 'tally-xml', headers: matrix.headers,
      rows: matrix.rows, detected: detectColumns(matrix.headers), skippedRows: 0 };
  }

  let matrix = !workbook && looksLikeHtml(head) ? readHtmlTable(new TextDecoder('utf-8', { fatal: false }).decode(bytes)) : [];
  if (!matrix.length) matrix = await readSpreadsheet(buffer);
  matrix = matrix.filter(row => row.some(value => value !== ''));
  if (!matrix.length) throw new Error('This file looks empty. Please check that the sheet has rows under the headings.');
  if (matrix.length < 2) throw new Error('We found the headings but no rows. Please add your products under the heading row.');

  const headerIndex = findHeaderRow(matrix);
  const headers = matrix[headerIndex].map((value, index) => value || `Column ${index + 1}`);
  const rows = matrix.slice(headerIndex + 1)
    .map(row => headers.map((_, index) => cell(row[index] ?? '')))
    .filter(row => !FOOTER_ROW.test(row[0] || '') && row.some(value => value !== ''));
  if (!rows.length) throw new Error('No product rows found under the headings. Please check the file and try again.');

  return { fileName: file.name, source: 'spreadsheet', headers, rows, detected: detectColumns(headers), skippedRows: headerIndex };
}

/** One row of the supplier's sheet, mapped onto the fields the portal stores. */
export function rowToObject(row: string[], mapping: Partial<Record<ImportField, number>>): Record<ImportField, string> {
  const item = {} as Record<ImportField, string>;
  IMPORT_FIELDS.forEach(field => {
    const index = mapping[field.key];
    item[field.key] = index === undefined ? '' : cell(row[index] ?? '');
  });
  return item;
}

/** Blank sheet with our headings and two filled examples, so the file arrives ready. */
export async function downloadTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const headings = IMPORT_FIELDS.map(field => field.label);
  const examples = [
    ['Premium Plywood BWP 18mm', 'Plywood', '900', 'sheets', '1650', '1420', '100', '50', 'PW-18-BWP', 'Century', 'BWP', '', ''],
    ['Mild Steel Round Bar 12mm', 'Steel', '4200', 'kg', '68', '61', '500', '100', 'MS-RB-12', 'Tata', 'IS 2062', '', ''],
  ];
  const notes = IMPORT_FIELDS.map(field => field.hint);
  // The explanations live on their own sheet: a hint row sitting under the headings would
  // come back as a product called "What the buyer should see" when the file is re-uploaded.
  const sheet = XLSX.utils.aoa_to_sheet([headings, ...examples]);
  sheet['!cols'] = headings.map((_, index) => ({ wch: Math.max(16, notes[index]?.length ?? 16, 20) }));
  const guide = XLSX.utils.aoa_to_sheet([['Column', 'What to put'], ...IMPORT_FIELDS.map(field => [field.label, field.hint])]);
  guide['!cols'] = [{ wch: 22 }, { wch: 46 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'My Products');
  XLSX.utils.book_append_sheet(book, guide, 'How to fill');
  XLSX.writeFile(book, 'RitzYard-Product-List.xlsx');
}
