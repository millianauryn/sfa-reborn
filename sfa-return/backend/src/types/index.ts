// Database types
export interface Principal {
  id: number;
  name: string;
  code: string;
}

export interface Territory {
  id: number;
  name: string;
  code: string;
}

export interface Sales {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  principal_id: number;
  territory_id: number;
  phone: string | null;
  is_active: boolean;
  created_at: Date;
}

export interface Outlet {
  id: number;
  name: string;
  code: string;
  address: string | null;
  territory_id: number;
  latitude: number | null;
  longitude: number | null;
  created_at: Date;
}

export interface SalesCallPlan {
  id: number;
  sales_id: number;
  outlet_id: number;
  is_active: boolean;
  created_at: Date;
}

export interface Product {
  id: number;
  name: string;
  principal_id: number;
  code: string;
  price_karton: number;
  price_box: number;
  price_pcs: number;
  is_active: boolean;
  created_at: Date;
}

export interface Order {
  id: number;
  faktur_no: string;
  sales_id: number;
  outlet_id: number;
  order_date: Date;
  total_amount: number;
  payment_method: 'cash' | 'kredit';
  order_type: 'route' | 'non-route';
  sales_latitude: number | null;
  sales_longitude: number | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  created_offline: boolean;
  synced_at: Date | null;
  created_at: Date;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number;
  qty_karton: number;
  qty_box: number;
  qty_pcs: number;
  unit_price: number;
  subtotal: number;
  created_at: Date;
}

export interface Visit {
  id: number;
  sales_id: number;
  outlet_id: number;
  visit_date: Date;
  visit_type: 'actual-route' | 'actual-non-route' | 'non-territory';
  has_order: boolean;
  order_id: number | null;
  photo_url: string | null;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
  created_offline: boolean;
  synced_at: Date | null;
  created_at: Date;
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: 'super_admin' | 'supervisor';
  is_active: boolean;
  created_at: Date;
  created_by: number | null;
}

export interface SupervisorTerritory {
  id: number;
  supervisor_id: number;
  territory_id: number;
  created_at: Date;
}

export interface Permission {
  id: number;
  code: string;
  name: string;
  category: string;
  created_at: Date;
}

export interface SupervisorPermission {
  id: number;
  supervisor_id: number;
  permission_id: number;
  granted: boolean;
  created_at: Date;
}

// Request/Response types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
}

export interface OfflineDataResponse {
  outlets: Outlet[];
  products: Product[];
  call_plan: { outlet_id: number }[];
  territories: Territory[];
}

export interface SyncOrderRequest {
  orders: SyncOrder[];
}

export interface SyncOrder {
  id: string;
  faktur_no: string;
  sales_id: number;
  outlet_id: number;
  order_date: string;
  total_amount: number;
  payment_method: 'cash' | 'kredit';
  order_type: 'route' | 'non-route';
  sales_latitude: number | null;
  sales_longitude: number | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  items: SyncOrderItem[];
}

export interface SyncOrderItem {
  product_id: number;
  qty_karton: number;
  qty_box: number;
  qty_pcs: number;
  unit_price: number;
  subtotal: number;
}

export interface SyncVisitRequest {
  visits: SyncVisit[];
}

export interface SyncVisit {
  id: string;
  sales_id: number;
  outlet_id: number;
  visit_date: string;
  visit_type: 'actual-route' | 'actual-non-route' | 'non-territory';
  has_order: boolean;
  order_id: string | null;
  photo_url: string | null;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface SalesSummaryResponse {
  sales: {
    id: number;
    name: string;
    principal: string;
    territory: string;
  };
  call_plan_total: number;
  visit_route: number;
  visit_non_route: number;
  visit_total: number;
  visit_coverage: number;
  ec_total: number;
  ec_route: number;
  ec_non_route: number;
  ec_rate: number;
  total_value: number;
}

export interface OrderWithDetails {
  id: number;
  faktur_no: string;
  outlet_name: string;
  outlet_code: string;
  order_date: string;
  total_amount: number;
  payment_method: string;
  order_type: 'route' | 'non-route';
  sales_latitude: number | null;
  sales_longitude: number | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  distance_meters: number | null;
  items: OrderItemWithProduct[];
}

export interface OrderItemWithProduct {
  id: number;
  product_id: number;
  product_name: string;
  qty_karton: number;
  qty_box: number;
  qty_pcs: number;
  unit_price: number;
  subtotal: number;
}

export interface VisitWithDetails {
  id: number;
  outlet_name: string;
  outlet_code: string;
  visit_date: string;
  photo_url: string | null;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface DashboardResponse {
  today_orders: number;
  today_visits: number;
  active_sales: number;
  total_sales: number;
  top_sales: TopSales[];
  orders_per_territory: TerritoryOrder[];
  recent_orders: OrderWithDetails[];
}

export interface TopSales {
  sales_id: number;
  sales_name: string;
  total_orders: number;
  total_value: number;
}

export interface TerritoryOrder {
  territory_id: number;
  territory_name: string;
  order_count: number;
  total_value: number;
}