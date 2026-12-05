import { create } from 'zustand';

// ============ Types ============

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
}

// ============ Auth Store ============

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (user: User, token: string) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  login: (user, token) => set({ user, token, isAuthenticated: true }),
  logout: () => set({ user: null, token: null, isAuthenticated: false }),
  updateUser: (userData) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...userData } : null,
    })),
}));

// ============ Documents Store ============

interface DocumentsState {
  documents: Document[];
  currentDocument: Document | null;
  isLoading: boolean;
  setDocuments: (documents: Document[]) => void;
  addDocument: (document: Document) => void;
  updateDocument: (id: string, updates: Partial<Document>) => void;
  removeDocument: (id: string) => void;
  setCurrentDocument: (document: Document | null) => void;
  setLoading: (loading: boolean) => void;
}

export const useDocumentsStore = create<DocumentsState>((set) => ({
  documents: [],
  currentDocument: null,
  isLoading: false,
  setDocuments: (documents) => set({ documents }),
  addDocument: (document) =>
    set((state) => ({ documents: [document, ...state.documents] })),
  updateDocument: (id, updates) =>
    set((state) => ({
      documents: state.documents.map((doc) =>
        doc.id === id ? { ...doc, ...updates } : doc
      ),
      currentDocument:
        state.currentDocument?.id === id
          ? { ...state.currentDocument, ...updates }
          : state.currentDocument,
    })),
  removeDocument: (id) =>
    set((state) => ({
      documents: state.documents.filter((doc) => doc.id !== id),
      currentDocument:
        state.currentDocument?.id === id ? null : state.currentDocument,
    })),
  setCurrentDocument: (document) => set({ currentDocument: document }),
  setLoading: (loading) => set({ isLoading: loading }),
}));

// ============ UI Store ============

interface UIState {
  isSidebarOpen: boolean;
  activeModal: string | null;
  modalData: unknown;
  toggleSidebar: () => void;
  openModal: (modal: string, data?: unknown) => void;
  closeModal: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  isSidebarOpen: false,
  activeModal: null,
  modalData: null,
  toggleSidebar: () =>
    set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
  openModal: (modal, data) => set({ activeModal: modal, modalData: data }),
  closeModal: () => set({ activeModal: null, modalData: null }),
}));

// ============ Offline Store ============

interface OfflineState {
  pendingSync: number;
  lastSyncTime: number | null;
  isOnline: boolean;
  queueCount: number;
  incrementPendingSync: () => void;
  decrementPendingSync: () => void;
  setPendingSync: (count: number) => void;
  setLastSyncTime: (time: number) => void;
  setOnlineStatus: (online: boolean) => void;
  setQueueCount: (count: number) => void;
}

export const useOfflineStore = create<OfflineState>((set) => ({
  pendingSync: 0,
  lastSyncTime: null,
  isOnline: true,
  queueCount: 0,
  incrementPendingSync: () =>
    set((state) => ({
      pendingSync: state.pendingSync + 1,
      queueCount: state.queueCount + 1,
    })),
  decrementPendingSync: () =>
    set((state) => ({
      pendingSync: Math.max(0, state.pendingSync - 1),
      queueCount: Math.max(0, state.queueCount - 1),
    })),
  setPendingSync: (count) => set({ pendingSync: count }),
  setLastSyncTime: (time) => set({ lastSyncTime: time }),
  setOnlineStatus: (online) => set({ isOnline: online }),
  setQueueCount: (count) => set({ queueCount: count }),
}));

// ============ Master Data Store ============

interface MasterDataState {
  divisions: Array<{ id: string; name: string; code?: string; isActive: boolean }>;
  principals: Array<{ id: string; name: string; code?: string; divisionId?: string; isActive: boolean }>;
  brands: Array<{ id: string; principalId: string; name: string; isActive: boolean }>;
  regions: Array<{ id: string; name: string; isActive: boolean }>;
  branches: Array<{
    id: string; name: string; code?: string; address?: string; city?: string;
    regionId?: string; divisionIds: string[]; regionIds: string[]; isActive: boolean;
  }>;
  criteria: Array<{ id: number; label: string; targetUnit?: string; sortOrder: number; active: boolean }>;
  positions: Array<{
    id: string; name: string; salesCode?: string;
    positionType: 'BM' | 'SPV' | 'SALES';
    branchIds: string[]; criteriaIds: string[]; active: boolean;
  }>;
  users: User[];
  setMasterData: (data: Partial<MasterDataState>) => void;
}

export const useMasterDataStore = create<MasterDataState>((set) => ({
  divisions: [],
  principals: [],
  brands: [],
  regions: [],
  branches: [],
  criteria: [],
  positions: [],
  users: [],
  setMasterData: (data) => set(data),
}));