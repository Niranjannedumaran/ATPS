import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Parse a numeric form input allowing the field to be cleared.
 * Blank / invalid / negative values normalize to 0 (never forced to a minimum of 1).
 */
export function parseNonNegative(raw: string): number {
  if (raw === null || raw === undefined || raw.trim() === '') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

/**
 * Parse a numeric input while preserving negative / invalid values so that
 * validation can surface them explicitly instead of silently turning them into 0.
 * Blank still clears to 0.
 */
export function parseNumberInput(raw: string): number {
  if (raw === null || raw === undefined || raw.trim() === '') return 0;
  return Number(raw);
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function currentFinancialYear(date = new Date()): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1; // 1..12
  const startYear = m >= 4 ? y : y - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

export function formatDateIN(isoDate: string | undefined | null): string {
  if (!isoDate) return '-';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatDateTimeIN(iso: string | undefined | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatWeight(grams: number | undefined | null, decimals = 3): string {
  const val = Number.isFinite(Number(grams)) ? Number(grams) : 0;
  return `${val.toFixed(decimals).replace(/\.?0+$/, (m) => (m.includes('.') ? '' : m))} g`;
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToCsv<T extends Record<string, unknown>>(
  filename: string,
  rows: T[],
  headers?: { key: keyof T; label: string }[]
): boolean {
  if (rows.length === 0) return false;
  const cols =
    headers ??
    (Object.keys(rows[0]) as Array<keyof T>).map((k) => ({
      key: k,
      label: String(k),
    }));
  const escapeCell = (val: unknown) => {
    let str = val === null || val === undefined ? '' : String(val);
    // CSV/Excel formula-injection hardening: neutralize text that starts with a
    // formula trigger (= + - @ tab CR) unless it is a plain negative number.
    const looksNumeric = /^-?\d{1,3}(,\d{3})*(\.\d+)?$|^-?\d+(\.\d+)?$/.test(str.trim());
    if (/^[=+\-@\t\r]/.test(str) && !looksNumeric) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    cols.map((c) => escapeCell(c.label)).join(','),
    ...rows.map((row) => cols.map((c) => escapeCell(row[c.key])).join(',')),
  ];
  downloadFile(filename, lines.join('\r\n'), 'text/csv;charset=utf-8;');
  return true;
}
