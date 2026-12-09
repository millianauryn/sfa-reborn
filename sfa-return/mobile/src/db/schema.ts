import { appSchema, tableSchema } from '@nozbe/watermelondb';

export const schema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'outlets',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'code', type: 'string', isOptional: true },
        { name: 'address', type: 'string', isOptional: true },
        { name: 'territory_id', type: 'number' },
        { name: 'latitude', type: 'number', isOptional: true },
        { name: 'longitude', type: 'number', isOptional: true },
        { name: 'is_call_plan', type: 'boolean' },
        { name: 'synced_at', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'products',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'principal_id', type: 'number' },
        { name: 'code', type: 'string', isOptional: true },
        { name: 'price_karton', type: 'number' },
        { name: 'price_box', type: 'number' },
        { name: 'price_pcs', type: 'number' },
        { name: 'synced_at', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'call_plan',
      columns: [
        { name: 'sales_id', type: 'number' },
        { name: 'outlet_id', type: 'number' },
        { name: 'synced_at', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'orders',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'faktur_no', type: 'string' },
        { name: 'sales_id', type: 'number' },
        { name: 'outlet_id', type: 'number' },
        { name: 'order_date', type: 'number' },
        { name: 'total_amount', type: 'number' },
        { name: 'payment_method', type: 'string' },
        { name: 'order_type', type: 'string' },
        { name: 'sales_latitude', type: 'number', isOptional: true },
        { name: 'sales_longitude', type: 'number', isOptional: true },
        { name: 'customer_latitude', type: 'number', isOptional: true },
        { name: 'customer_longitude', type: 'number', isOptional: true },
        { name: 'synced', type: 'boolean' },
        { name: 'synced_at', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'order_items',
      columns: [
        { name: 'order_id', type: 'string' },
        { name: 'product_id', type: 'number' },
        { name: 'qty_karton', type: 'number' },
        { name: 'qty_box', type: 'number' },
        { name: 'qty_pcs', type: 'number' },
        { name: 'unit_price', type: 'number' },
        { name: 'subtotal', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'visits',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'sales_id', type: 'number' },
        { name: 'outlet_id', type: 'number' },
        { name: 'visit_date', type: 'number' },
        { name: 'visit_type', type: 'string' },
        { name: 'has_order', type: 'boolean' },
        { name: 'order_id', type: 'string', isOptional: true },
        { name: 'photo_url', type: 'string', isOptional: true },
        { name: 'reason', type: 'string', isOptional: true },
        { name: 'latitude', type: 'number', isOptional: true },
        { name: 'longitude', type: 'number', isOptional: true },
        { name: 'synced', type: 'boolean' },
        { name: 'synced_at', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'photos',
      columns: [
        { name: 'visit_id', type: 'string', isOptional: true },
        { name: 'local_uri', type: 'string' },
        { name: 'server_url', type: 'string', isOptional: true },
        { name: 'synced', type: 'boolean' },
      ],
    }),
    tableSchema({
      name: 'sync_queue',
      columns: [
        { name: 'type', type: 'string' }, // 'orders' | 'visits' | 'photos'
        { name: 'local_id', type: 'string' },
        { name: 'status', type: 'string' }, // 'pending' | 'syncing' | 'synced' | 'failed'
        { name: 'retry_count', type: 'number' },
        { name: 'last_attempt', type: 'number', isOptional: true },
      ],
    }),
  ],
});

export type Tables = 
  | 'outlets' 
  | 'products' 
  | 'call_plan' 
  | 'orders' 
  | 'order_items' 
  | 'visits' 
  | 'photos' 
  | 'sync_queue';