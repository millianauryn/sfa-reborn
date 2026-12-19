// Type definitions for SFA Return Mobile App

export interface User {
  id: string;
  username: string;
  role: 'superadmin' | 'officer' | 'observer';
  salesCode?: string;
  positionId?: string;
  avatarKey?: string;
  avatarColor?: string;
  branchIds: string[];
  criteriaIds: string[] | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Outlet {
  id: string;
  name: string;
  code?: string;
  address?: string;
  city?: string;
  regionId?: string;
  divisionIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Position {
  id: string;
  name: string;
  salesCode?: string;
  positionType: 'BM' | 'SPV' | 'SALES';
  joinDate?: string;
  parentPositionId?: string;
  branchIds: string[];
  criteriaIds: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Division {
  id: string;
  name: string;
  code?: string;
  isActive: boolean;
  createdAt: string;
}

export interface Principal {
  id: string;
  name: string;
  code?: string;
  address?: string;
  divisionId?: string;
  isActive: boolean;
  createdAt: string;
}

export interface Brand {
  id: string;
  principalId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
}

export interface Region {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
}

export interface Branch {
  id: string;
  name: string;
  code?: string;
  address?: string;
  city?: string;
  regionId?: string;
  divisionIds: string[];
  regionIds: string[];
  isActive: boolean;
  createdAt: string;
}

export interface DocumentFormat {
  id: number;
  name: string;
  version: string;
  active: number;
  createdAt: string;
}

export interface CriteriaDefinition {
  id: number;
  label: string;
  targetUnit?: string;
  formula?: string;
  sortOrder: number;
  active: number;
  createdAt: string;
  updatedAt: string;
}

export interface Document {
  id: string;
  ownerId: string;
  formatId: number;
  divisionId?: string;
  salesman?: string;
  salesmanPositionId?: string;
  product?: string;
  period: string;
  periodEnd?: string;
  docKind: 'sales' | 'spv';
  positionId?: number;
  status: 'Draft' | 'Final';
  wilayah?: string;
  insentifTotal?: number;
  kwitansi?: KwitansiData | null;
  divisi?: string;
  golonganRows: GolonganRow[];
  criteriaRows: CriteriaRow[];
  createdAt: string;
  updatedAt: string;
}

export interface GolonganRow {
  id: string;
  documentId: string;
  parentId?: string;
  label?: string;
  principalId?: string;
  brandId?: string;
  target?: number;
  achievement?: number;
  sortOrder: number;
  isGroup: boolean;
  createdAt: string;
}

export interface CriteriaRow {
  id: string;
  documentId: string;
  criteriaId: number;
  label: string;
  targetUnit?: string;
  formula?: string;
  targetValue?: number;
  achievementValue?: number;
  percentage?: number;
  percentageValue?: number;
  status?: string;
  incentiveAmount?: number;
  sortOrder: number;
}

export interface KwitansiData {
  penerima: string;
  jumlahUang: string;
  keterangan: string;
  terbilang: string;
  nominal: string;
}

export interface SyncQueueItem {
  id: string;
  type: 'create' | 'update' | 'delete';
  entity: 'document' | 'user' | 'position' | 'master-data';
  entityId: string;
  payload: any;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SyncQueue {
  items: SyncQueueItem[];
  pending: number;
  synced: number;
  failed: number;
}

export interface SpvPreview {
  golonganRows: SpvGolonganRow[];
  criteriaRows: SpvCriteriaRow[];
}

export interface SpvGolonganRow {
  principalId?: number;
  principalName?: string;
  brandId?: number;
  brandName?: string;
  label?: string;
  target: number;
  achievement: number;
}

export interface SpvCriteriaRow {
  criteriaId: number;
  label: string;
  targetUnit: string;
  formula: string;
  targetValue: number;
  achievementValue: number;
  incentiveAmount: number | null;
  sortOrder: number;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: string;
  newValue?: string;
  createdAt: string;
}

export interface ApiResponse<T> {
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  user: User;
}

export interface CreateDocumentRequest {
  formatId: number;
  divisionId?: string;
  salesman?: string;
  product?: string;
  period: string;
  periodEnd?: string;
  docKind: 'sales' | 'spv';
  positionId?: number;
  wilayah?: string;
  insentifTotal?: number;
  golonganRows: GolonganRowInput[];
  criteriaRows: CriteriaRowInput[];
  kwitansi?: KwitansiData;
  divisi?: string;
}

export interface GolonganRowInput {
  label?: string;
  parentIndex?: number;
  type: 'brand' | 'principal' | 'total-divisi' | 'total' | 'divisi';
  divisi?: string;
  target?: number;
  achievement?: number;
  isGroup?: boolean;
  principalId?: string;
  brandId?: string;
}

export interface CriteriaRowInput {
  criteriaId: number;
  targetValue?: number;
  achievementValue?: number;
  percentageValue?: number;
  incentiveAmount?: number;
}

export interface UpdateDocumentRequest extends Partial<CreateDocumentRequest> {
  auditReason?: string;
}

export interface SpvPreviewRequest {
  positionId: number;
  period: string;
  periodEnd?: string;
}

export interface FinalizeDocumentRequest {
  auditReason?: string;
}

// Offline types
export interface OfflineAction {
  id: string;
  type: 'create' | 'update' | 'delete';
  endpoint: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  payload: any;
  timestamp: number;
  retries: number;
}

export interface OfflineState {
  queue: OfflineAction[];
  isOnline: boolean;
  lastSync: number | null;
}

// Settings
export interface AppSettings {
  autoSync: boolean;
  syncInterval: number; // minutes
  notificationsEnabled: boolean;
  gpsEnabled: boolean;
  theme: 'light' | 'dark' | 'system';
  language: 'id' | 'en';
}

// Navigation types
export type RootStackParamList = {
  Login: undefined;
  Dashboard: undefined;
  Documents: undefined;
  DocumentDetail: { documentId: string };
  SpvDocument: { documentId?: string };
  CallPlan: undefined;
  ActivityProgress: undefined;
  OrderEntry: { outletId?: string; resume?: boolean };
  MasterData: undefined;
  Orders: undefined;
  OrderDetail: { documentId: string };
  Sync: undefined;
  Profile: undefined;
  ARCollection: undefined;
  Catalog: undefined;
  RegisterOutlet: undefined;
  Approvals: undefined;
  Returns: undefined;
  OutletStock: undefined;
  StockLocation: undefined;
  Inbox: undefined;
  NoOrder: undefined;
};

export type TabParamList = {
  Dashboard: undefined;
  Orders: undefined;
  Sync: undefined;
};