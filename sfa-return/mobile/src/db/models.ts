import { Model } from '@nozbe/watermelondb';
import { field, text, date, children, readonly } from '@nozbe/watermelondb/decorators';
import { Associations } from '@nozbe/watermelondb/Model';

export class Outlet extends Model {
  static table = 'outlets';
  static associations: Associations = {
    orders: { type: 'has_many', foreignKey: 'outlet_id' },
    visits: { type: 'has_many', foreignKey: 'outlet_id' },
  };

  @text('name') name!: string;
  @text('code') code!: string;
  @text('address') address!: string;
  @field('territory_id') territoryId!: number;
  @field('latitude') latitude!: number;
  @field('longitude') longitude!: number;
  @field('is_call_plan') isCallPlan!: boolean;
  @date('synced_at') syncedAt!: Date;

  orders!: any;
  visits!: any;
}

export class Product extends Model {
  static table = 'products';
  static associations: Associations = {
    orderItems: { type: 'has_many', foreignKey: 'product_id' },
  };

  @text('name') name!: string;
  @field('principal_id') principalId!: number;
  @text('code') code!: string;
  @field('price_karton') priceKarton!: number;
  @field('price_box') priceBox!: number;
  @field('price_pcs') pricePcs!: number;
  @date('synced_at') syncedAt!: Date;

  orderItems!: any;
}

export class CallPlan extends Model {
  static table = 'call_plan';
  static associations: Associations = {
    outlet: { type: 'belongs_to', key: 'outlet_id' },
  };

  @field('sales_id') salesId!: number;
  @field('outlet_id') outletId!: number;
  @date('synced_at') syncedAt!: Date;

  outlet!: any;
}

export class Order extends Model {
  static table = 'orders';
  static associations: Associations = {
    items: { type: 'has_many', foreignKey: 'order_id' },
    visit: { type: 'has_many', foreignKey: 'order_id' },
  };

  @text('faktur_no') fakturNo!: string;
  @field('sales_id') salesId!: number;
  @field('outlet_id') outletId!: number;
  @date('order_date') orderDate!: Date;
  @field('total_amount') totalAmount!: number;
  @text('payment_method') paymentMethod!: 'cash' | 'kredit';
  @text('order_type') orderType!: 'route' | 'non-route';
  @field('sales_latitude') salesLatitude!: number;
  @field('sales_longitude') salesLongitude!: number;
  @field('customer_latitude') customerLatitude!: number;
  @field('customer_longitude') customerLongitude!: number;
  @field('synced') synced!: boolean;
  @date('synced_at') syncedAt!: Date;

  @children('order_items') items!: any;
  visit!: any;
}

export class OrderItem extends Model {
  static table = 'order_items';
  static associations: Associations = {
    order: { type: 'belongs_to', key: 'order_id' },
    product: { type: 'belongs_to', key: 'product_id' },
  };

  @text('order_id') orderId!: string;
  @field('product_id') productId!: number;
  @field('qty_karton') qtyKarton!: number;
  @field('qty_box') qtyBox!: number;
  @field('qty_pcs') qtyPcs!: number;
  @field('unit_price') unitPrice!: number;
  @field('subtotal') subtotal!: number;

  order!: any;
  product!: any;
}

export class Visit extends Model {
  static table = 'visits';
  static associations: Associations = {
    photos: { type: 'has_many', foreignKey: 'visit_id' },
  };

  @field('sales_id') salesId!: number;
  @field('outlet_id') outletId!: number;
  @date('visit_date') visitDate!: Date;
  @text('visit_type') visitType!: 'actual-route' | 'actual-non-route' | 'non-territory';
  @field('has_order') hasOrder!: boolean;
  @text('order_id') orderId!: string;
  @text('photo_url') photoUrl!: string;
  @text('reason') reason!: string;
  @field('latitude') latitude!: number;
  @field('longitude') longitude!: number;
  @field('synced') synced!: boolean;
  @date('synced_at') syncedAt!: Date;

  @children('photos') photos!: any;
}

export class Photo extends Model {
  static table = 'photos';
  static associations: Associations = {
    visit: { type: 'belongs_to', key: 'visit_id' },
  };

  @text('visit_id') visitId!: string;
  @text('local_uri') localUri!: string;
  @text('server_url') serverUrl!: string;
  @field('synced') synced!: boolean;
}

export class SyncQueue extends Model {
  static table = 'sync_queue';

  @text('type') type!: 'orders' | 'visits' | 'photos';
  @text('local_id') localId!: string;
  @text('status') status!: 'pending' | 'syncing' | 'synced' | 'failed';
  @field('retry_count') retryCount!: number;
  @date('last_attempt') lastAttempt!: Date;
}