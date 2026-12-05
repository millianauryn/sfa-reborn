import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  Modal,
  TextInput,
  Linking,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { MapPin, Eye, Download, Filter, ChevronDown } from 'lucide-react-native';
import { useStore } from '../../store';
import { format } from 'date-fns';
import { api } from '../../services/api';
import { AppSelect } from '../../components/AppSelect';

interface Order {
  id: number;
  faktur_no: string;
  sales_name: string;
  outlet_name: string;
  outlet_code: string;
  territory_name: string;
  order_date: string;
  total_amount: number;
  payment_method: 'cash' | 'kredit';
  order_type: 'route' | 'non-route';
  sales_latitude: number | null;
  sales_longitude: number | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  items: Array<{
    product_name: string;
    qty_karton: number;
    qty_box: number;
    qty_pcs: number;
    subtotal: number;
  }>;
}

interface FilterState {
  search: string;
  sales_id: string;
  territory_id: string;
  start_date: string;
  end_date: string;
  order_type: string;
  payment_method: string;
}

export default function OrdersScreen() {
  const { user } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    sales_id: '',
    territory_id: '',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(new Date(), 'yyyy-MM-dd'),
    order_type: '',
    payment_method: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  const canExport = !!user;

  useEffect(() => {
    fetchData();
    fetchFilterOptions();
  }, []);

  const cleanParams = () => {
    const params: Record<string, string> = {};
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params[key] = value;
    });
    return params;
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      const data = await api.get('/admin/orders', { params: cleanParams() });
      setOrders(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch orders:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchFilterOptions = async () => {
    try {
      const [salesRes, territoriesRes] = await Promise.all([
        api.get('/admin/sales'),
        api.get('/admin/territories'),
      ]);
      setSales(Array.isArray(salesRes) ? salesRes : []);
      setTerritories(Array.isArray(territoriesRes) ? territoriesRes : []);
    } catch (error) {
      console.error('Failed to fetch filter options:', error);
    }
  };

  const handleExport = async (fmt: 'csv' | 'excel') => {
    setExportLoading(true);
    try {
      const params = cleanParams();
      const file = await api.exportGet('/admin/export/orders', params, fmt);
      const dateStr = format(new Date(), 'yyyyMMdd');
      const fileUri = `${FileSystem.cacheDirectory}orders-${dateStr}.${file.ext}`;
      await FileSystem.writeAsStringAsync(fileUri, file.data, {
        encoding: file.encoding === 'base64' ? FileSystem.EncodingType.Base64 : FileSystem.EncodingType.UTF8,
      });
      await Sharing.shareAsync(fileUri, {
        mimeType: fmt === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: 'Export Order',
      });
    } catch (error: any) {
      console.error('Export failed:', error);
      alert(`Gagal export: ${error.message}`);
    } finally {
      setExportLoading(false);
    }
  };

  const filteredOrders = orders.filter(o =>
    !filters.search ||
    o.faktur_no.toLowerCase().includes(filters.search.toLowerCase()) ||
    o.sales_name.toLowerCase().includes(filters.search.toLowerCase()) ||
    o.outlet_name.toLowerCase().includes(filters.search.toLowerCase())
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerTitle}>Data Order (EC)</Text>
            <Text style={styles.headerSubtitle}>Kelola data order entry call dari sales</Text>
          </View>
          {canExport && (
            <View style={styles.exportButtons}>
              <TouchableOpacity style={styles.exportButton} onPress={() => handleExport('csv')} disabled={exportLoading}>
                <Download size={20} color="#007AFF" />
                <Text style={styles.exportButtonText}>CSV</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.exportButtonSecondary} onPress={() => handleExport('excel')} disabled={exportLoading}>
                <Download size={20} color="#34C759" />
                <Text style={styles.exportButtonTextSecondary}>Excel</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Filters */}
        <View style={styles.filterCard}>
          <View style={styles.filterHeader}>
            <Text style={styles.filterTitle}>Filter</Text>
            <TouchableOpacity
              style={[styles.filterToggle, showFilters && styles.filterToggleActive]}
              onPress={() => setShowFilters(!showFilters)}
            >
              <Filter size={20} color="#333" />
              <Text style={styles.filterToggleText}>{showFilters ? 'Sembunyikan' : 'Tampilkan'} Filter</Text>
              <ChevronDown
                size={20}
                color="#333"
                style={{ transform: [{ rotate: showFilters ? '180deg' : '0deg' }] }}
              />
            </TouchableOpacity>
          </View>

          {showFilters && (
            <View style={styles.filterBody}>
              <View style={styles.filterItem}>
                <Text style={styles.filterLabel}>Pencarian</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Faktur, Sales, Outlet..."
                  value={filters.search}
                  onChangeText={text => setFilters({...filters, search: text})}
                />
              </View>
              <View style={styles.filterItem}>
                <AppSelect
                  label="Sales"
                  placeholder="Semua Sales"
                  selectedValue={filters.sales_id}
                  onSelect={value => setFilters({...filters, sales_id: value})}
                  options={[
                    { value: '', label: 'Semua Sales' },
                    ...sales.map(s => ({ value: String(s.id), label: s.name })),
                  ]}
                />
              </View>
              <View style={styles.filterItem}>
                <AppSelect
                  label="Wilayah"
                  placeholder="Semua Wilayah"
                  selectedValue={filters.territory_id}
                  onSelect={value => setFilters({...filters, territory_id: value})}
                  options={[
                    { value: '', label: 'Semua Wilayah' },
                    ...territories.map(t => ({ value: String(t.id), label: t.name })),
                  ]}
                />
              </View>
              <View style={styles.filterItem}>
                <AppSelect
                  label="Tipe Order"
                  placeholder="Semua"
                  selectedValue={filters.order_type}
                  onSelect={value => setFilters({...filters, order_type: value})}
                  options={[
                    { value: '', label: 'Semua' },
                    { value: 'route', label: 'Route (Hitam)' },
                    { value: 'non-route', label: 'Non-Route (Merah)' },
                  ]}
                />
              </View>
              <View style={styles.filterItem}>
                <AppSelect
                  label="Pembayaran"
                  placeholder="Semua"
                  selectedValue={filters.payment_method}
                  onSelect={value => setFilters({...filters, payment_method: value})}
                  options={[
                    { value: '', label: 'Semua' },
                    { value: 'cash', label: 'Tunai' },
                    { value: 'kredit', label: 'Kredit' },
                  ]}
                />
              </View>
              <View style={styles.filterItem}>
                <Text style={styles.filterLabel}>Tanggal Mulai</Text>
                <TextInput
                  style={styles.input}
                  placeholder="yyyy-MM-dd"
                  value={filters.start_date}
                  onChangeText={text => setFilters({...filters, start_date: text})}
                />
              </View>
              <View style={styles.filterItem}>
                <Text style={styles.filterLabel}>Tanggal Akhir</Text>
                <TextInput
                  style={styles.input}
                  placeholder="yyyy-MM-dd"
                  value={filters.end_date}
                  onChangeText={text => setFilters({...filters, end_date: text})}
                />
              </View>
              <TouchableOpacity
                style={styles.resetButton}
                onPress={() => setFilters({
                  search: '', sales_id: '', territory_id: '',
                  start_date: format(new Date(), 'yyyy-MM-dd'),
                  end_date: format(new Date(), 'yyyy-MM-dd'),
                  order_type: '', payment_method: ''
                })}
              >
                <Text style={styles.resetButtonText}>Reset Filter</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.applyButton} onPress={fetchData}>
                <Text style={styles.applyButtonText}>Terapkan</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Stats Summary */}
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Order</Text>
            <Text style={styles.statValue}>{filteredOrders.length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Route</Text>
            <Text style={styles.statValue}>{filteredOrders.filter(o => o.order_type === 'route').length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Non-Route</Text>
            <Text style={styles.statValue}>{filteredOrders.filter(o => o.order_type === 'non-route').length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Nilai</Text>
            <Text style={styles.statValueSmall}>
              Rp {filteredOrders.reduce((sum, o) => sum + o.total_amount, 0).toLocaleString('id-ID')}
            </Text>
          </View>
        </View>

        {/* Orders Table */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Daftar Order</Text>
          {filteredOrders.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>
                {filters.search ? 'Tidak ada order yang cocok' : 'Tidak ada data order'}
              </Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                <View style={styles.tableHeader}>
                  <Text style={[styles.tableCell, styles.cellFaktur, styles.tableHeaderText]}>Faktur</Text>
                  <Text style={[styles.tableCell, styles.cellSales, styles.tableHeaderText]}>Sales</Text>
                  <Text style={[styles.tableCell, styles.cellOutlet, styles.tableHeaderText]}>Outlet</Text>
                  <Text style={[styles.tableCell, styles.cellTerritory, styles.tableHeaderText]}>Wilayah</Text>
                  <Text style={[styles.tableCell, styles.cellTime, styles.tableHeaderText]}>Waktu</Text>
                  <Text style={[styles.tableCell, styles.cellType, styles.tableHeaderText]}>Tipe</Text>
                  <Text style={[styles.tableCell, styles.cellTotal, styles.tableHeaderText]}>Total</Text>
                  <Text style={[styles.tableCell, styles.cellPayment, styles.tableHeaderText]}>Bayar</Text>
                  <Text style={[styles.tableCell, styles.cellLocation, styles.tableHeaderText]}>Lokasi</Text>
                  <Text style={[styles.tableCell, styles.cellAction, styles.tableHeaderText]}>Aksi</Text>
                </View>
                {filteredOrders.map(item => (
                  <View key={item.faktur_no} style={styles.tableRow}>
                    <Text style={[styles.tableCell, styles.cellFaktur, styles.fontMono]}>{item.faktur_no}</Text>
                    <Text style={[styles.tableCell, styles.cellSales]}>{item.sales_name}</Text>
                    <View style={[styles.tableCell, styles.cellOutlet]}>
                      <Text style={styles.fontMedium}>{item.outlet_name}</Text>
                      <Text style={styles.cellCode}>{item.outlet_code}</Text>
                    </View>
                    <Text style={[styles.tableCell, styles.cellTerritory]}>{item.territory_name}</Text>
                    <Text style={[styles.tableCell, styles.cellTime]}>
                      {format(new Date(item.order_date), 'dd MMM HH:mm')}
                    </Text>
                    <View style={[styles.tableCell, styles.cellType]}>
                      <View style={[styles.badge, item.order_type === 'route' ? styles.badgeRoute : styles.badgeNonRoute]}>
                        <Text style={styles.badgeText}>{item.order_type === 'route' ? 'ROUTE' : 'NON-ROUTE'}</Text>
                      </View>
                    </View>
                    <Text style={[styles.tableCell, styles.cellTotal]}>
                      Rp {item.total_amount.toLocaleString('id-ID')}
                    </Text>
                    <View style={[styles.tableCell, styles.cellPayment]}>
                      <View style={[styles.badge, item.payment_method === 'cash' ? styles.badgeCash : styles.badgeKredit]}>
                        <Text style={styles.badgeText}>{item.payment_method.toUpperCase()}</Text>
                      </View>
                    </View>
                    <View style={[styles.tableCell, styles.cellLocation]}>
                      {item.sales_latitude != null && item.sales_longitude != null && (
                        <TouchableOpacity
                          style={styles.locationButton}
                          onPress={() => Linking.openURL(
                            `https://www.google.com/maps/dir/${item.sales_latitude},${item.sales_longitude}/${item.customer_latitude},${item.customer_longitude}`
                          )}
                        >
                          <MapPin size={18} color="#007AFF" />
                        </TouchableOpacity>
                      )}
                    </View>
                    <View style={[styles.tableCell, styles.cellAction]}>
                      <TouchableOpacity style={styles.actionButton} onPress={() => setSelectedOrder(item)}>
                        <Eye size={20} color="#333" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
      </ScrollView>

      {/* Order Detail Modal */}
      <Modal
        visible={!!selectedOrder}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedOrder(null)}
      >
        {selectedOrder && (
          <View style={styles.modalOverlay}>
            <View style={styles.modal}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Detail Order: {selectedOrder.faktur_no}</Text>
                <TouchableOpacity onPress={() => setSelectedOrder(null)}>
                  <Text style={styles.modalClose}>✕</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalContent}>
                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>No Faktur</Text>
                    <Text style={[styles.detailValue, styles.fontMono]}>{selectedOrder.faktur_no}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Sales</Text>
                    <Text style={styles.detailValue}>{selectedOrder.sales_name}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Outlet</Text>
                    <Text style={styles.detailValue}>{selectedOrder.outlet_name}</Text>
                    <Text style={[styles.detailValue, styles.textGray, styles.fontSmall]}>{selectedOrder.outlet_code}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Wilayah</Text>
                    <Text style={styles.detailValue}>{selectedOrder.territory_name}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Waktu Order</Text>
                    <Text style={styles.detailValue}>
                      {format(new Date(selectedOrder.order_date), 'dd MMMM yyyy HH:mm')}
                    </Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Tipe Order</Text>
                    <View style={styles.badgeRow}>
                      <View style={[styles.badge, selectedOrder.order_type === 'route' ? styles.badgeRoute : styles.badgeNonRoute]}>
                        <Text style={styles.badgeText}>
                          {selectedOrder.order_type === 'route' ? 'ROUTE' : 'NON-ROUTE'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Pembayaran</Text>
                    <View style={styles.badgeRow}>
                      <View style={[styles.badge, selectedOrder.payment_method === 'cash' ? styles.badgeCash : styles.badgeKredit]}>
                        <Text style={styles.badgeText}>{selectedOrder.payment_method.toUpperCase()}</Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Total</Text>
                    <Text style={[styles.detailValue, styles.textPrimary, styles.fontXLarge]}>
                      Rp {selectedOrder.total_amount.toLocaleString('id-ID')}
                    </Text>
                  </View>
                </View>

                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Detail Produk</Text>
                  {selectedOrder.items.map((item, idx) => (
                    <View key={idx} style={styles.orderItem}>
                      <View style={styles.orderItemInfo}>
                        <Text style={styles.orderItemName}>{item.product_name}</Text>
                        <Text style={styles.orderItemQty}>
                          {item.qty_karton}K {item.qty_box}B {item.qty_pcs}P
                        </Text>
                      </View>
                      <Text style={styles.orderItemSubtotal}>
                        Rp {item.subtotal.toLocaleString('id-ID')}
                      </Text>
                    </View>
                  ))}
                </View>

                {selectedOrder.sales_latitude != null && selectedOrder.customer_latitude != null && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Lokasi GPS</Text>
                    <View style={styles.gpsGrid}>
                      <View style={styles.gpsCard}>
                        <Text style={styles.gpsLabel}>Lokasi Sales</Text>
                        <Text style={[styles.fontMono, styles.gpsValue]}>
                          {selectedOrder.sales_latitude?.toFixed(6)}, {selectedOrder.sales_longitude?.toFixed(6)}
                        </Text>
                        <TouchableOpacity
                          style={styles.gpsButton}
                          onPress={() => Linking.openURL(
                            `https://maps.google.com/?q=${selectedOrder.sales_latitude},${selectedOrder.sales_longitude}`
                          )}
                        >
                          <MapPin size={16} color="#007AFF" />
                          <Text style={styles.gpsButtonText}>Buka di Maps</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={styles.gpsCard}>
                        <Text style={styles.gpsLabel}>Lokasi Customer</Text>
                        <Text style={[styles.fontMono, styles.gpsValue]}>
                          {selectedOrder.customer_latitude?.toFixed(6)}, {selectedOrder.customer_longitude?.toFixed(6)}
                        </Text>
                        <TouchableOpacity
                          style={styles.gpsButton}
                          onPress={() => Linking.openURL(
                            `https://maps.google.com/?q=${selectedOrder.customer_latitude},${selectedOrder.customer_longitude}`
                          )}
                        >
                          <MapPin size={16} color="#007AFF" />
                          <Text style={styles.gpsButtonText}>Buka di Maps</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.routeButton}
                      onPress={() => Linking.openURL(
                        `https://www.google.com/maps/dir/${selectedOrder.sales_latitude},${selectedOrder.sales_longitude}/${selectedOrder.customer_latitude},${selectedOrder.customer_longitude}`
                      )}
                    >
                      <MapPin size={20} color="#fff" />
                      <Text style={styles.routeButtonText}>Lihat Rute (Sales → Customer)</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            </View>
          </View>
        )}
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  headerLeft: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#111' },
  headerSubtitle: { fontSize: 12, color: '#666', marginTop: 2 },
  exportButtons: { flexDirection: 'row', gap: 8 },
  exportButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E5F1FF', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
  },
  exportButtonSecondary: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E8F8EE', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
  },
  exportButtonText: { color: '#007AFF', fontWeight: '600', fontSize: 13 },
  exportButtonTextSecondary: { color: '#34C759', fontWeight: '600', fontSize: 13 },
  filterCard: { backgroundColor: '#fff', borderRadius: 12, marginHorizontal: 16, padding: 16 },
  filterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filterTitle: { fontSize: 16, fontWeight: '700', color: '#111' },
  filterToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#f0f0f0',
  },
  filterToggleActive: { backgroundColor: '#E5F1FF' },
  filterToggleText: { color: '#333', fontSize: 13, fontWeight: '600' },
  filterBody: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  filterItem: { width: '31%', minWidth: 150 },
  filterLabel: { fontSize: 11, color: '#999', marginBottom: 4, textTransform: 'uppercase' },
  input: {
    borderWidth: 1, borderColor: '#ddd', borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff', fontSize: 14,
  },
  resetButton: {
    alignSelf: 'center', backgroundColor: '#f0f0f0', borderRadius: 8,
    paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: '#ddd',
  },
  resetButtonText: { color: '#333', fontWeight: '600', fontSize: 13 },
  applyButton: {
    alignSelf: 'center', backgroundColor: '#007AFF', borderRadius: 8,
    paddingHorizontal: 16, paddingVertical: 10,
  },
  applyButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  statCard: { flex: 1, minWidth: '22%', backgroundColor: '#fff', borderRadius: 10, padding: 12, alignItems: 'center' },
  statLabel: { fontSize: 10, color: '#999' },
  statValue: { fontSize: 20, fontWeight: '700', color: '#111', marginTop: 2 },
  statValueSmall: { fontSize: 13, fontWeight: '700', color: '#007AFF', marginTop: 2 },
  card: { backgroundColor: '#fff', borderRadius: 12, margin: 16, padding: 12 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#111', marginBottom: 8 },
  emptyContainer: { padding: 32, alignItems: 'center' },
  emptyText: { color: '#999', fontSize: 14 },
  tableHeader: { flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#eee', paddingBottom: 8 },
  tableHeaderText: { fontWeight: '700', fontSize: 11, color: '#666' },
  tableRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f5f5f5', paddingVertical: 8 },
  tableCell: { fontSize: 12, color: '#333', paddingRight: 10 },
  cellFaktur: { width: 130 },
  cellSales: { width: 110 },
  cellOutlet: { width: 160 },
  cellTerritory: { width: 110 },
  cellTime: { width: 110 },
  cellType: { width: 100 },
  cellTotal: { width: 120 },
  cellPayment: { width: 90 },
  cellLocation: { width: 60 },
  cellAction: { width: 60 },
  fontMono: { fontFamily: 'monospace' },
  fontMedium: { fontWeight: '600' },
  cellCode: { fontSize: 10, color: '#999', marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  badgeText: { fontSize: 9, fontWeight: '700', color: '#fff' },
  badgeRoute: { backgroundColor: '#111' },
  badgeNonRoute: { backgroundColor: '#E53935' },
  badgeCash: { backgroundColor: '#34C759' },
  badgeKredit: { backgroundColor: '#FF9500' },
  locationButton: { padding: 6 },
  actionButton: { padding: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modal: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '85%' },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#111', flex: 1 },
  modalClose: { fontSize: 18, color: '#999', paddingHorizontal: 8 },
  modalBody: { padding: 16 },
  modalContent: { paddingBottom: 40 },
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  detailItem: { width: '47%' },
  detailLabel: { fontSize: 10, color: '#999', textTransform: 'uppercase' },
  detailValue: { fontSize: 14, fontWeight: '600', color: '#111', marginTop: 2 },
  textGray: { color: '#999', fontWeight: '400' },
  fontSmall: { fontSize: 11 },
  textPrimary: { color: '#007AFF' },
  fontXLarge: { fontSize: 18 },
  badgeRow: { marginTop: 4 },
  section: { marginTop: 20 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#111', marginBottom: 8 },
  orderItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f5f5f5' },
  orderItemInfo: { flex: 1 },
  orderItemName: { fontSize: 13, fontWeight: '600', color: '#333' },
  orderItemQty: { fontSize: 11, color: '#999', marginTop: 2 },
  orderItemSubtotal: { fontSize: 13, fontWeight: '700', color: '#007AFF' },
  gpsGrid: { flexDirection: 'row', gap: 8 },
  gpsCard: { flex: 1, backgroundColor: '#f9f9f9', borderRadius: 10, padding: 12 },
  gpsLabel: { fontSize: 10, color: '#999', textTransform: 'uppercase' },
  gpsValue: { fontSize: 11, color: '#333', marginTop: 4 },
  gpsButton: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  gpsButtonText: { color: '#007AFF', fontSize: 12, fontWeight: '600' },
  routeButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#007AFF', borderRadius: 10, paddingVertical: 12, marginTop: 12,
  },
  routeButtonText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});