/**
 * Formatters for SFA Return Mobile App
 * Based on Stitch design system specifications
 */

// Currency formatting (Indonesian Rupiah)
export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '-';
  }
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// Short currency (e.g., "175jt" for 175,000,000)
export function formatCurrencyShort(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '-';
  }
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1)}M`;
  }
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1)}jt`;
  }
  if (amount >= 1_000) {
    return `${(amount / 1_000).toFixed(1)}rb`;
  }
  return amount.toString();
}

// Number formatting with Indonesian locale
export function formatNumber(num: number | null | undefined): string {
  if (num === null || num === undefined || isNaN(num)) {
    return '-';
  }
  return new Intl.NumberFormat('id-ID').format(num);
}

// Percentage formatting
export function formatPercentage(value: number, decimals: number = 1): string {
  if (value === null || value === undefined || isNaN(value)) {
    return '0.0%';
  }
  return `${value.toFixed(decimals)}%`;
}

// Date formatting (Indonesian locale)
export function formatDate(date: Date | string, options?: Intl.DateTimeFormatOptions): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) {
    return '-';
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(d);
}

// Period formatting (YYYY-MM to "MMM YYYY")
export function formatPeriod(period: string): string {
  if (!period || !/^\d{4}-\d{2}$/.test(period)) {
    return period;
  }
  const [year, month] = period.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'short',
    year: 'numeric',
  }).format(date);
}

// Current period label (e.g., "03 Des 2026")
export function getCurrentPeriodLabel(): string {
  const now = new Date();
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(now);
}

// Time formatting (HH:MM:SS 24-hour format with tabular nums)
export function formatTime(date: Date | string, options?: Intl.DateTimeFormatOptions): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) {
    return '--:--:--';
  }
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    ...options,
  }).format(d);
}

// Short time (HH:MM)
export function formatShortTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) {
    return '--:--';
  }
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

// Duration formatting (from seconds)
export function formatDuration(seconds: number): string {
  if (seconds < 0) seconds = 0;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Short duration (HH:MM)
export function formatShortDuration(seconds: number): string {
  if (seconds < 0) seconds = 0;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

// Phone number formatting (Indonesian)
export function formatPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('62')) {
    return `+${cleaned}`;
  }
  if (cleaned.startsWith('0')) {
    return `+62${cleaned.slice(1)}`;
  }
  return `+62${cleaned}`;
}

// Sales code formatting (e.g., SLS-014)
export function formatSalesCode(code: string | number): string {
  const num = typeof code === 'number' ? code : parseInt(String(code), 10);
  if (isNaN(num)) return String(code);
  return `SLS-${num.toString().padStart(3, '0')}`;
}

// Outlet ID formatting
export function formatOutletId(id: string | number): string {
  const num = typeof id === 'number' ? id : parseInt(String(id), 10);
  if (isNaN(num)) return String(id);
  return num.toString().padStart(5, '0');
}

// Truncate text with ellipsis
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + '...';
}

// Parse money input (strict parser matching server)
export function parseMoney(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const s = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Validate period format (YYYY-MM)
export function isValidPeriod(value: string): boolean {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

// Compare periods (YYYY-MM strings)
export function comparePeriods(a: string, b: string): number {
  if (!isValidPeriod(a) || !isValidPeriod(b)) return 0;
  return a.localeCompare(b);
}

// Generate period options for select
export function generatePeriodOptions(count: number = 12): string[] {
  const options: string[] = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    options.push(`${year}-${month}`);
  }
  return options;
}

// Month names in Indonesian
export const INDONESIAN_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

export function monthNames(): string[] {
  return INDONESIAN_MONTHS.map((m, i) => `${m} ${new Date().getFullYear() - (i > new Date().getMonth() ? 1 : 0)}`);
}