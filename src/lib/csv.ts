/**
 * Splits CSV text into records of fields (RFC 4180): fields are separated by commas,
 * records by CRLF, LF or a lone CR, and a field in double quotes may hold commas, line
 * breaks and `""` for a quote. A quote inside an unquoted field is kept as text, as is
 * anything after a closing quote. Returns null when a quoted field never closes.
 */
export function parseCsv(text: string): string[][] | null {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let at = 0;
  // Whether the current record has started, so a final line break adds no empty record.
  let started = false;

  const endField = () => {
    record.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
    started = false;
  };

  while (at < text.length) {
    const char = text[at];
    if (quoted) {
      if (char === '"') {
        if (text[at + 1] === '"') {
          field += '"';
          at += 2;
          continue;
        }
        quoted = false;
      } else {
        field += char;
      }
      at++;
      continue;
    }
    started = true;
    if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      endField();
    } else if (char === "\r" || char === "\n") {
      endRecord();
      if (char === "\r" && text[at + 1] === "\n") at++;
    } else {
      field += char;
    }
    at++;
  }
  if (quoted) return null;
  if (started) endRecord();
  return records;
}

/** Characters that make a spreadsheet read a cell as a formula (OWASP CSV injection). */
const FORMULA_START = /^[\s]*[=+\-@]|^[\t\r]/;

/**
 * One CSV cell, safe to open in Excel or Google Sheets: a value that could start a
 * formula (`=`, `+`, `-` or `@`, after any leading whitespace, or a leading tab or carriage
 * return) gets a `'` prefix so it is read as text. Then a value with a comma, quote or line
 * break is quoted, with quotes doubled.
 */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** CSV text from rows of cells: CRLF line endings, a line break after every row. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}
