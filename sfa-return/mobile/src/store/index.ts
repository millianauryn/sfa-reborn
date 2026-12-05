import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { database, collections, Outlet, Product, Order, Visit, SyncQueue } from '../db';

export interface SalesUser {
  id: number;
  name: string;
  email: string;
  principalId: number;
  territoryId: number;
  principalName?: string;
  territoryName?: string;
}

export interface OutletWithCallPlan extends Outlet {
  isCallPlan: boolean;
}

export interface ProductWithPrincipal extends Product {
  principalName?: string;
}

interface AppState {
  // Auth
  user: SalesUser | null;
  token: string | null;
  isAuthenticated: boolean;
  setAuth: (user: SalesUser, token: string) => void;
  logout: () => void;

  // Offline data
  outlets: OutletWithCallPlan[];
  products: ProductWithPrincipal[];
  callPlanOutletIds: number[];
  lastSyncTime: Date | null;
  setOfflineData: (data: {
    outlets: any[];
    products: any[];
    callPlan: { outlet_id: number }[];
  }) => Promise<void>;

  // Current visit
  currentOutlet: OutletWithCallPlan | null;
  setCurrentOutlet: (outlet: OutletWithCallPlan | null) => void;

  // Current order
  currentOrderItems: OrderItem[];
  addOrderItem: (item: OrderItem) => void;
  removeOrderItem: (productId: number) => void;
  updateOrderItem: (productId: number, qty: Partial<{ karton: number; box: number; pcs: number }>) => void;
  clearOrderItems: () => void;

  // Sync
  syncStatus: {
    pendingOrders: number;
    pendingVisits: number;
    pendingPhotos: number;
    failedQueue: number;
    isSyncing: boolean;
  };
  updateSyncStatus: () => Promise<void>;

  // GPS
  currentLocation: { latitude: number; longitude: number } | null;
  setCurrentLocation: (location: { latitude: number; longitude: number }) => void;
}

export interface OrderItem {
  productId: number;
  productName: string;
  priceKarton: number;
  priceBox: number;
  pricePcs: number;
  qtyKarton: number;
  qtyBox: number;
  qtyPcs: number;
  subtotal: number;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Auth
      user: null,
      token: null,
      isAuthenticated: false,
      setAuth: (user, token) => set({ user, token, isAuthenticated: true }),
      logout: () => set({ user: null, token: null, isAuthenticated: false }),

      // Offline data
      outlets: [],
      products: [],
      callPlanOutletIds: [],
      lastSyncTime: null,
      setOfflineData: async (data) => {
        await database.write(async () => {
          // Clear and insert outlets
          await collections.outlets.query().destroyAllPermanently();
          for (const outlet of data.outlets) {
            await collections.outlets.create(o => {
              o.id = outlet.id.toString();
              o.name = outlet.name;
              o.code = outlet.code;
              o.address = outlet.address;
              o.territoryId = outlet.territory_id;
              o.latitude = outlet.latitude;
              o.longitude = outlet.longitude;
              o.isCallPlan = false; // Will be updated by call plan
            });
          }

          // Clear and insert products
          await collections.products.query().destroyAllPermanently();
          for (const product of data.products) {
            await collections.products.create(p => {
              p.id = product.id.toString();
              p.name = product.name;
              p.principalId = product.principal_id;
              p.code = product.code;
              p.priceKarton = product.price_karton;
              p.priceBox = product.price_box;
              p.pricePcs = product.price_pcs;
            });
          }

          // Clear and insert call plan
          await collections.callPlan.query().destroyAllPermanently();
          for (const cp of data.call_plan) {
            await collections.callPlan.create(c => {
              c.id = `cp_${cp.outlet_id}`;
              c.salesId = 0; // Will be set from user
              c.outletId = cp.outlet_id;
            });
          }
        });

        const callPlanIds = data.callPlan.map(cp => cp.outlet_id);
        const outletsWithCallPlan = data.outlets.map(o => ({
          ...o,
          isCallPlan: callPlanIds.includes(o.id),
        }));

        set({
          outlets: outletsWithCallPlan,
          products: data.products,
          callPlanOutletIds: callPlanIds,
          lastSyncTime: new Date(),
        });
      },

      // Current visit
      currentOutlet: null,
      setCurrentOutlet: (outlet) => set({ currentOutlet: outlet }),

      // Current order
      currentOrderItems: [],
      addOrderItem: (item) => set(state => ({
        currentOrderItems: [...state.currentOrderItems, item]
      })),
      removeOrderItem: (productId) => set(state => ({
        currentOrderItems: state.currentOrderItems.filter(i => i.productId !== productId)
      })),
      updateOrderItem: (productId, qty) => set(state => ({
        currentOrderItems: state.currentOrderItems.map(item => {
          if (item.productId === productId) {
            const newKarton = qty.karton ?? item.qtyKarton;
            const newBox = qty.box ?? item.qtyBox;
            const newPcs = qty.pcs ?? item.qtyPcs;
            return {
              ...item,
              qtyKarton: newKarton,
              qtyBox: newBox,
              qtyPcs: newPcs,
              subtotal: newKarton * item.priceKarton + newBox * item.priceBox + newPcs * item.pricePcs,
            };
          }
          return item;
        })
      })),
      clearOrderItems: () => set({ currentOrderItems: [] }),

      // Sync
      syncStatus: {
        pendingOrders: 0,
        pendingVisits: 0,
        pendingPhotos: 0,
        failedQueue: 0,
        isSyncing: false,
      },
      updateSyncStatus: async () => {
        // This will be called from sync service
      },

      // GPS
      currentLocation: null,
      setCurrentLocation: (location) => set({ currentLocation: location }),
    }),
    {
      name: 'sfa-mobile-storage',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);