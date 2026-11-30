/**
 * CSV reader for the exchange files (contract §1).
 *
 * UTF-8 with BOM, `;` between fields, `"` around text, `""` for a literal
 * quote, `.` for decimals, no thousands separator. A control row `"#EOF";<n>`
 * closes every file and states how many data rows preceded it.
 *
 * Deliberately hand-written rather than pulled from a library: the format is
 * fixed and narrow, and the structural faults this has to detect — a stray
 * blank row, a shifted column, a missing terminator — are exactly the ones a
 * forgiving parser papers over.
 */

export interface CsvParseIssue {
  code: string;
  message: string;
  /** 1-based line number in the file, header included. */
  line?: number;
}

export interface CsvFile {
  header: string[];
  /** Data rows, `#EOF` excluded. */
  rows: string[][];
  /** Row count declared by `#EOF`, or null when the row was absent. */
  declaredCount: number | null;
  /** Line number each data row came from, for error messages. */
  lineOfRow: number[];
}

export type CsvParseResult =
  | { ok: true; file: CsvFile; issues: CsvParseIssue[] }
  | { ok: false; issues: CsvParseIssue[] };

const BOM = "﻿";

/**
 * Decode bytes as UTF-8, refusing anything that is not.
 *
 * A file saved as Windows-1251 is the classic way for an export to arrive
 * mangled, and it must be rejected at Level 1 rather than imported as mojibake.
 */
export function decodeUtf8(input: Buffer | Uint8Array | string): { ok: true; text: string } | { ok: false; issue: CsvParseIssue } {
  if (typeof input === "string") return { ok: true, text: stripBom(input) };
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(input);
    return { ok: true, text: stripBom(text) };
  } catch {
    return {
      ok: false,
      issue: { code: "encoding_not_utf8", message: "Файл не в кодуванні UTF-8" },
    };
  }
}

function stripBom(text: string): string {
  return text.startsWith(BOM) ? text.slice(BOM.length) : text;
}

/**
 * Split CSV text into rows of fields.
 *
 * Handles quoted fields containing `;`, newlines and doubled quotes. Returns
 * the line each row started on so that later errors can point at it.
 */
function splitRows(text: string): { rows: string[][]; lines: number[] } {
  const rows: string[][] = [];
  const lines: number[] = [];

  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;
  let rowHasContent = false;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    lines.push(rowStartLine);
    row = [];
    rowHasContent = false;
    rowStartLine = line;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") line++;
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      rowHasContent = true;
      continue;
    }
    if (ch === ";") {
      endField();
      rowHasContent = true;
      continue;
    }
    if (ch === "\r") continue;
    if (ch === "\n") {
      line++;
      endRow();
      continue;
    }
    field += ch;
    if (ch.trim() !== "") rowHasContent = true;
  }

  // Trailing newline leaves an empty pending row; a file that does not end in a
  // newline leaves a real one.
  if (field !== "" || row.length > 0 || rowHasContent) endRow();

  return { rows, lines };
}

/**
 * Parse an exchange file into a header and data rows.
 *
 * Structural faults are returned as issues rather than thrown: the caller
 * reports them as Level 1 and rejects the file.
 */
export function parseCsv(input: Buffer | Uint8Array | string): CsvParseResult {
  const decoded = decodeUtf8(input);
  if (!decoded.ok) return { ok: false, issues: [decoded.issue] };

  const issues: CsvParseIssue[] = [];
  const { rows, lines } = splitRows(decoded.text);

  if (rows.length === 0) {
    return { ok: false, issues: [{ code: "file_empty", message: "Файл не містить жодного рядка" }] };
  }

  const header = rows[0].map((h) => h.trim());
  const body = rows.slice(1);
  const bodyLines = lines.slice(1);

  // A blank row between records is forbidden outright (contract §1). Silently
  // skipping them would let a mangled export through with fewer rows than it
  // claims — which is precisely what the #EOF count is there to catch.
  const dataRows: string[][] = [];
  const lineOfRow: number[] = [];
  let declaredCount: number | null = null;

  for (let i = 0; i < body.length; i++) {
    const r = body[i];
    const isBlank = r.every((c) => c.trim() === "");
    if (isBlank) {
      issues.push({ code: "blank_row", message: "Порожній рядок-розділювач", line: bodyLines[i] });
      continue;
    }
    if (r[0].trim() === "#EOF") {
      const n = Number(r[1]);
      declaredCount = Number.isInteger(n) ? n : NaN;
      if (Number.isNaN(declaredCount)) {
        issues.push({
          code: "eof_count_not_a_number",
          message: `Рядок #EOF містить "${r[1] ?? ""}" — це не кількість рядків`,
          line: bodyLines[i],
        });
      }
      // Anything after #EOF is not data.
      if (i < body.length - 1) {
        const trailing = body.slice(i + 1).filter((t) => t.some((c) => c.trim() !== ""));
        if (trailing.length > 0) {
          issues.push({
            code: "rows_after_eof",
            message: `Після рядка #EOF є ще рядки: ${trailing.length}`,
            line: bodyLines[i + 1],
          });
        }
      }
      break;
    }
    dataRows.push(r);
    lineOfRow.push(bodyLines[i]);
  }

  return { ok: true, file: { header, rows: dataRows, declaredCount, lineOfRow }, issues };
}
