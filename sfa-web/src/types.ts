// SFA Return Web: shared API types

export interface AuthUser {
  id: number;
  username: string;
  role: 'superadmin' | 'officer' | 'observer';
  salesCode?: string | null;
  positionId?: number | null;
  branchIds: number[];
}

export type DocStatus = 'Draft' | 'Final';

export interface DocumentRow {
  id: number;
  ownerId: number;
  formatId: number | null;
  divisionId: number | null;
  salesman: string | null;
  product: string | null;
  period: string | null;
  periodEnd: string | null;
  docKind: string;
  positionId: number | null;
  status: DocStatus;
  wilayah: string | null;
  insentifTotal: number | null;
  subtotal?: number | null;
  discountTotal?: number | null;
  taxRate?: number | null;
  taxTotal?: number | null;
  grandTotal?: number | null;
  photoUrl?: string | null;
  divisi: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GolonganRow {
  id: number;
  documentId: number;
  label: string | null;
  principalId: number | null;
  brandId: number | null;
  target: number | null;
  achievement: number | null;
  sortOrder: number;
  isGroup: number;
}

export interface CriteriaRow {
  id: number;
  documentId: number;
  criteriaId: number;
  label: string;
  targetUnit: string | null;
  formula: string | null;
  targetValue: number | null;
  achievementValue: number | null;
  percentage: number | null;
  percentageValue: number | null;
  status: string | null;
  incentiveAmount: number | null;
  sortOrder: number;
}

export interface OrderLine {
  id: number;
  documentId: number;
  productId: number | null;
  productName: string | null;
  uom: string | null;
  qty: number;
  unitPrice: number | null;
  discount: number | null;
  amount: number;
  sortOrder: number;
}

export interface DocumentDetail extends DocumentRow {
  kwitansi: unknown;
  golonganRows: GolonganRow[];
  criteriaRows: CriteriaRow[];
  orderLines: OrderLine[];
}

export interface Division { id: number; name: string; code: string | null }
export interface Principal { id: number; name: string; code: string | null; divisionId: number | null }
export interface Brand { id: number; name: string; principalId: number }
export interface Region { id: number; name: string }
export interface Branch {
  id: number;
  name: string;
  code: string | null;
  city: string | null;
  regionId: number | null;
  latitude: number | null;
  longitude: number | null;
}

export interface MasterData {
  divisions: Division[];
  principals: Principal[];
  brands: Brand[];
  regions: Region[];
  branches: Branch[];
}

export interface UserRow {
  id: number;
  username: string;
  role: 'superadmin' | 'admin' | 'supervisor' | 'direksi' | 'sales' | 'officer' | 'observer';
  salesCode: string | null;
  deviceId: string | null;
  positionId: number | null;
  active: boolean;
  createdAt: string;
}

export const formatIDR = (value: number | null | undefined): string =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
    .format(value ?? 0);

// Compact form for chart axes: "482,5 jt", "1,2 M"
export const formatIDRShort = (value: number | null | undefined): string => {
  const v = value ?? 0;
  if (Math.abs(v) >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)} rb`;
  return String(v);
};

export const formatDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

// Local calendar date as YYYY-MM-DD. toISOString() would shift the day for
// timezones ahead of UTC (e.g. WITA, UTC+8) between midnight and 08:00.
export const localDateISO = (d: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
