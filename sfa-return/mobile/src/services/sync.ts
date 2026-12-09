import { database, collections } from '../db';
import { api } from './api';
import { SyncQueue } from '../db/models';
import { Q } from '@nozbe/watermelondb';

const BATCH_SIZE = 10;
const SYNC_INTERVAL = 30000; // 30 seconds
const RETRY_DELAY = 60000; // 1 minute
const MAX_RETRIES = 3;

class SyncService {
  private isSyncing = false;
  private syncTimer: NodeJS.Timeout | null = null;
  private onlineListener: (() => void) | null = null;

  start() {
    if (this.syncTimer) return;
    
    // Initial sync
    this.syncAll();
    
    // Periodic sync
    this.syncTimer = setInterval(() => {
      this.syncAll();
    }, SYNC_INTERVAL);

    // Listen for online/offline events
    this.onlineListener = () => this.syncAll();
    // Add event listeners for online/offline if needed
  }

  stop() {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    this.onlineListener = null;
  }

  async syncAll() {
    if (this.isSyncing) return;
    
    this.isSyncing = true;
    try {
      await this.syncOrders();
      await this.syncVisits();
      await this.syncPhotos();
    } catch (error) {
      console.error('Sync failed:', error);
    } finally {
      this.isSyncing = false;
    }
  }

  async syncOrders() {
    const pendingOrders = await collections.orders
      .query(Q.where('synced', false))
      .fetch();

    if (pendingOrders.length === 0) return;

    // Process in batches
    for (let i = 0; i < pendingOrders.length; i += BATCH_SIZE) {
      const batch = pendingOrders.slice(i, i + BATCH_SIZE);
      await this.syncOrderBatch(batch);
    }
  }

  private async syncOrderBatch(orders: any[]) {
    const syncData = orders.map(order => this.formatOrderForSync(order));
    
    try {
      await api.syncOrders(syncData);
      
      // Mark as synced
      await database.write(async () => {
        for (const order of orders) {
          await order.update(o => {
            o.synced = true;
            o.syncedAt = new Date();
          });
        }
      });
      
      console.log(`Synced ${orders.length} orders`);
    } catch (error) {
      console.error('Order sync batch failed:', error);
      throw error;
    }
  }

  private formatOrderForSync(order: any) {
    return {
      id: order.id,
      faktur_no: order.fakturNo,
      sales_id: order.salesId,
      outlet_id: order.outletId,
      order_date: order.orderDate.toISOString(),
      total_amount: order.totalAmount,
      payment_method: order.paymentMethod,
      order_type: order.orderType,
      sales_latitude: order.salesLatitude,
      sales_longitude: order.salesLongitude,
      customer_latitude: order.customerLatitude,
      customer_longitude: order.customerLongitude,
      items: order.items?.map((item: any) => ({
        product_id: item.productId,
        qty_karton: item.qtyKarton,
        qty_box: item.qtyBox,
        qty_pcs: item.qtyPcs,
        unit_price: item.unitPrice,
        subtotal: item.subtotal,
      })) || [],
    };
  }

  async syncVisits() {
    const pendingVisits = await collections.visits
      .query(Q.where('synced', false))
      .fetch();

    if (pendingVisits.length === 0) return;

    for (let i = 0; i < pendingVisits.length; i += BATCH_SIZE) {
      const batch = pendingVisits.slice(i, i + BATCH_SIZE);
      await this.syncVisitBatch(batch);
    }
  }

  private async syncVisitBatch(visits: any[]) {
    const syncData = visits.map(visit => ({
      id: visit.id,
      sales_id: visit.salesId,
      outlet_id: visit.outletId,
      visit_date: visit.visitDate.toISOString(),
      visit_type: visit.visitType,
      has_order: visit.hasOrder,
      order_id: visit.orderId,
      photo_url: visit.photoUrl,
      reason: visit.reason,
      latitude: visit.latitude,
      longitude: visit.longitude,
    }));

    try {
      await api.syncVisits(syncData);
      
      await database.write(async () => {
        for (const visit of visits) {
          await visit.update(v => {
            v.synced = true;
            v.syncedAt = new Date();
          });
        }
      });
      
      console.log(`Synced ${visits.length} visits`);
    } catch (error) {
      console.error('Visit sync batch failed:', error);
      throw error;
    }
  }

  async syncPhotos() {
    const pendingPhotos = await collections.photos
      .query(Q.where('synced', false))
      .fetch();

    for (const photo of pendingPhotos) {
      try {
        const url = await api.uploadPhoto(photo.localUri);
        await database.write(async () => {
          await photo.update(p => {
            p.serverUrl = url;
            p.synced = true;
          });
        });
      } catch (error) {
        console.error('Photo sync failed:', error);
      }
    }
  }

  // Add to sync queue for retry logic
  async addToQueue(type: 'orders' | 'visits' | 'photos', localId: string) {
    await database.write(async () => {
      await collections.syncQueue.create(q => {
        q.type = type;
        q.localId = localId;
        q.status = 'pending';
        q.retryCount = 0;
      });
    });
  }

  async processQueue() {
    const queueItems = await collections.syncQueue
      .query(
        Q.where('status', 'pending'),
        Q.or(
          Q.where('status', 'failed'),
          Q.where('retry_count', Q.lt(MAX_RETRIES))
        )
      )
      .fetch();

    for (const item of queueItems) {
      await database.write(async () => {
        await item.update(i => {
          i.status = 'syncing';
          i.retryCount = i.retryCount + 1;
          i.lastAttempt = new Date();
        });
      });

      try {
        if (item.type === 'orders') {
          await this.retryOrder(item.localId);
        } else if (item.type === 'visits') {
          await this.retryVisit(item.localId);
        } else if (item.type === 'photos') {
          await this.retryPhoto(item.localId);
        }

        await database.write(async () => {
          await item.update(i => {
            i.status = 'synced';
          });
        });
      } catch (error) {
        await database.write(async () => {
          await item.update(i => {
            i.status = 'failed';
          });
        });
      }
    }
  }

  private async retryOrder(localId: string) {
    const order = await collections.orders.find(localId);
    const syncData = this.formatOrderForSync(order);
    await api.syncOrders([syncData]);
    
    await database.write(async () => {
      await order.update(o => {
        o.synced = true;
        o.syncedAt = new Date();
      });
    });
  }

  private async retryVisit(localId: string) {
    const visit = await collections.visits.find(localId);
    const syncData = {
      id: visit.id,
      sales_id: visit.salesId,
      outlet_id: visit.outletId,
      visit_date: visit.visitDate.toISOString(),
      visit_type: visit.visitType,
      has_order: visit.hasOrder,
      order_id: visit.orderId,
      photo_url: visit.photoUrl,
      reason: visit.reason,
      latitude: visit.latitude,
      longitude: visit.longitude,
    };
    await api.syncVisits([syncData]);
    
    await database.write(async () => {
      await visit.update(v => {
        v.synced = true;
        v.syncedAt = new Date();
      });
    });
  }

  private async retryPhoto(localId: string) {
    const photo = await collections.photos.find(localId);
    const url = await api.uploadPhoto(photo.localUri);
    
    await database.write(async () => {
      await photo.update(p => {
        p.serverUrl = url;
        p.synced = true;
      });
    });
  }

  // Get sync status
  async getSyncStatus() {
    const [pendingOrders, pendingVisits, pendingPhotos, failedQueue] = await Promise.all([
      collections.orders.query(Q.where('synced', false)).fetchCount(),
      collections.visits.query(Q.where('synced', false)).fetchCount(),
      collections.photos.query(Q.where('synced', false)).fetchCount(),
      collections.syncQueue.query(Q.where('status', 'failed')).fetchCount(),
    ]);

    return {
      pendingOrders,
      pendingVisits,
      pendingPhotos,
      failedQueue,
      isSyncing: this.isSyncing,
    };
  }
}

export const syncService = new SyncService();