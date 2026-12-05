import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { schema } from './schema';
import {
  Outlet, Product, CallPlan, Order, OrderItem, Visit, Photo, SyncQueue
} from './models';

const adapter = new SQLiteAdapter({
  schema,
  dbName: 'sfa_mobile',
  onSetUpError: (error) => {
    console.error('Database setup error:', error);
  },
});

export const database = new Database({
  adapter,
  modelClasses: [Outlet, Product, CallPlan, Order, OrderItem, Visit, Photo, SyncQueue],
});

export const collections = {
  outlets: database.collections.get<Outlet>('outlets'),
  products: database.collections.get<Product>('products'),
  callPlan: database.collections.get<CallPlan>('call_plan'),
  orders: database.collections.get<Order>('orders'),
  orderItems: database.collections.get<OrderItem>('order_items'),
  visits: database.collections.get<Visit>('visits'),
  photos: database.collections.get<Photo>('photos'),
  syncQueue: database.collections.get<SyncQueue>('sync_queue'),
};

export type { Outlet, Product, CallPlan, Order, OrderItem, Visit, Photo, SyncQueue };