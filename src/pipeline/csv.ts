/*
 * CSV as Excel and Google Sheets write it (RFC 4180): commas between
 * fields, a field in double quotes if it holds a comma, a quote or a line
 * break, and a quote inside one written twice. No dependencies, so it runs
 * on the server and in the browser alike.
 */

/** Rows of fields. Blank lines are dropped; a leading byte order mark is ignored. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}

function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Rows to CSV text, one line per row, ending with a line break. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

// A cell a spreadsheet would run as a formula: one starting with =, +, -,
// @, a tab or a carriage return.
const FORMULA = /^[=+\-@\t\r]/;

/**
 * The CSV made safe to open in a spreadsheet: every cell that would start
 * a formula gets a leading apostrophe, which Excel and Google Sheets take
 * as "this is text" and don't show (so =HYPERLINK(…) in a company's name
 * stays text). For downloads only; parseCsvRecords takes the apostrophe
 * off again, so an exported file imports unchanged.
 */
export function forSpreadsheet(text: string): string {
  return toCsv(parseCsv(text).map((r) => r.map((v) => (FORMULA.test(v) ? `'${v}` : v))));
}

/**
 * A CSV with a header row as records keyed by the header, lower-cased and
 * trimmed, with spaces as underscores ("Next due" → next_due). Missing
 * fields are "", and a spreadsheet guard (forSpreadsheet) is taken off.
 */
export function parseCsvRecords(text: string): { header: string[]; records: Record<string, string>[] } {
  const [first = [], ...rest] = parseCsv(text);
  const header = first.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const records = rest.map((r) => Object.fromEntries(header.map((h, i) => [h, unguard((r[i] ?? "").trim()).trim()])));
  return { header, records };
}

/** A cell from forSpreadsheet back as it was: '=1 → =1, '+44… → +44…. */
function unguard(value: string): string {
  return value.startsWith("'") && FORMULA.test(value.slice(1)) ? value.slice(1) : value;
}
