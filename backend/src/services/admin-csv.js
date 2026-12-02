import { HttpError } from '../http.js';

function normalizeName(value) {
  return value.normalize('NFKC').replace(/[\u2018\u2019\u02bb\u02bc]/gu, "'").trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

function parseCsv(source) {
  const records = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closedQuote = false;
  const input = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let index = 0; index <= input.length; index++) {
    const character = input[index] ?? '\n';
    if (quoted) {
      if (character !== '"') cell += character;
      else if (input[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (character === ',' || character === '\n') {
      row.push(cell.trim());
      cell = '';
      closedQuote = false;
      if (character === '\n') {
        if (row.some(Boolean)) records.push(row);
        row = [];
      }
    } else if (character === '"' && cell === '' && !closedQuote) quoted = true;
    else if (character === '"' || closedQuote) throw new HttpError(400, 'Check quoting in the CSV.');
    else cell += character;
  }
  if (quoted) throw new HttpError(400, 'A quoted CSV field is not closed.');
  return records;
}

function indexNames(items) {
  const index = new Map();
  for (const item of items.filter(({ active }) => active)) {
    const key = normalizeName(item.name);
    const matches = index.get(key) ?? [];
    matches.push(item);
    index.set(key, matches);
  }
  return index;
}

export function previewCsv(directory, sourceText) {
  const [header, ...rows] = parseCsv(sourceText);
  const required = ['merchant', 'product', 'price', 'quantity', 'date'];
  const columns = header?.map(normalizeName) ?? [];
  if (required.some((column) => !columns.includes(column)) || new Set(columns).size !== columns.length) {
    throw new HttpError(400, 'CSV must include merchant, product, price, quantity and date columns.');
  }
  if (!rows.length || rows.length > 500) throw new HttpError(400, 'The CSV must contain 1 to 500 rows.');

  const merchants = indexNames(directory.merchants);
  const products = indexNames(directory.products);
  const seen = new Set();

  return rows.map((fields, index) => {
    const value = Object.fromEntries(columns.map((column, position) => [column, fields[position] ?? '']));
    const merchantMatches = merchants.get(normalizeName(value.merchant)) ?? [];
    const merchant = merchantMatches.length === 1 ? merchantMatches[0] : undefined;
    const productMatches = products.get(normalizeName(value.product)) ?? [];
    const linked = productMatches.filter(({ merchantId }) => merchantId && merchantId === merchant?.id);
    const candidates = linked.length ? linked : productMatches;
    const product = candidates.length === 1 ? candidates[0] : undefined;
    const price = /^\d+$/.test(value.price) ? Number(value.price) : 0;
    const quantity = /^\d+(\.\d+)?$/.test(value.quantity) ? Number(value.quantity) : 0;
    const errors = [];
    if (fields.length !== columns.length) errors.push('The number of fields does not match the header.');
    if (!merchant) errors.push('Use a unique active merchant name from the directory.');
    if (!product) errors.push('Use a unique active product name from the catalog.');
    if (!Number.isSafeInteger(price) || price <= 0) errors.push('Price must be a positive whole number in UZS.');
    if (!Number.isFinite(quantity) || quantity < 0.001) errors.push('Quantity must be at least 0.001.');
    if (!validDate(value.date)) errors.push('Date must use YYYY-MM-DD.');
    const key = [merchant?.id, product?.id, value.date].join(':');
    if (!errors.length && seen.has(key)) errors.push('Duplicate merchant, product and date in the CSV.');
    if (!errors.length) seen.add(key);
    return {
      row: index + 1, merchantName: value.merchant, productName: value.product,
      price: Number.isFinite(price) ? price : 0, quantity: Number.isFinite(quantity) ? quantity : 0, date: value.date,
      merchantId: merchant?.id, productId: product?.id, errors,
    };
  });
}