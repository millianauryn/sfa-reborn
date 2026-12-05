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
  Image,
  Linking,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Download, Filter, Eye, Image as ImageIcon, MapPin, X } from 'lucide-react-native';
import { useStore } from '../../store';
import { api } from '../../services/api';
import { format } from 'date-fns';
import { AppSelect } from '../../components/AppSelect';

interface Visit {
  id: number;
  sales_name: string;
  outlet_name: string;
  outlet_code: string;
  territory_name: string;
  visit_date: string;
  visit_type: 'actual-route' | 'actual-non-route' | 'non-territory';
  has_order: boolean;
  photo_url: string | null;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
  order_id: number | null;
}

interface FilterState {
  search: string;
  sales_id: string;
  territory_id: string;
  start_date: string;
  end_date: string;
  visit_type: string;
  has_photo: string;
}

export default function VisitsScreen() {
  const { user } = useStore();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    sales_id: '',
    territory_id: '',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(new Date(), 'yyyy-MM-dd'),
    visit_type: '',
    has_photo: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const canExportVisits = !!user;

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
      const data = await api.get('/admin/visits', { params: cleanParams() });
      setVisits(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch visits:', error);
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
      const file = await api.exportGet('/admin/export/visits', cleanParams(), fmt);
      const dateStr = format(new Date(), 'yyyyMMdd');
      const fileUri = `${FileSystem.cacheDirectory}visits-${dateStr}.${file.ext}`;
      await FileSystem.writeAsStringAsync(fileUri, file.data, {
        encoding: file.encoding === 'base64' ? FileSystem.EncodingType.Base64 : FileSystem.EncodingType.UTF8,
      });
      await Sharing.shareAsync(fileUri, {
        mimeType: fmt === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: 'Export Kunjungan',
      });
    } catch (error: any) {
      console.error('Export failed:', error);
      alert(`Gagal export: ${error.message}`);
    } finally {
      setExportLoading(false);
    }
  };

  const getVisitTypeBadge = (type: string) => {
    switch (type) {
      case 'actual-route':
        return <View style={[styles.badge, styles.badgeRoute]}><Text style={styles.badgeText}>ACTUAL ROUTE</Text></View>;
      case 'actual-non-route':
        return <View style={[styles.badge, styles.badgeNonRoute]}><Text style={styles.badgeText}>ACTUAL NON-ROUTE</Text></View>;
      case 'non-territory':
        return <View style={[styles.badge, styles.badgeNonTerritory]}><Text style={styles.badgeText}>NON-TERRITORY</Text></View>;
      default:
        return <View style={[styles.badge, styles.badgeDefault]}><Text style={styles.badgeText}>{type}</Text></View>;
    }
  };

  const getHasOrderBadge = (hasOrder: boolean, orderId: number | null) => {
    if (hasOrder && orderId) {
      return <View style={[styles.badge, styles.badgeCash]}><Text style={styles.badgeText}>ADA ORDER</Text></View>;
    }
    return <View style={[styles.badge, styles.badgeDefault]}><Text style={styles.badgeText}>TANPA ORDER</Text></View>;
  };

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
            <Text style={styles.headerTitle}>Data Kunjungan (Visit)</Text>
            <Text style={styles.headerSubtitle}>Monitoring kunjungan sales ke outlet</Text>
          </View>
          {canExportVisits && (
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
            </TouchableOpacity>
          </View>

          {showFilters && (
            <View style={styles.filterBody}>
              <View style={styles.filterItem}>
                <Text style={styles.filterLabel}>Pencarian</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Sales, Outlet, Alasan..."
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
                  label="Tipe Kunjungan"
                  placeholder="Semua"
                  selectedValue={filters.visit_type}
                  onSelect={value => setFilters({...filters, visit_type: value})}
                  options={[
                    { value: '', label: 'Semua' },
                    { value: 'actual-route', label: 'Actual Route' },
                    { value: 'actual-non-route', label: 'Actual Non-Route' },
                    { value: 'non-territory', label: 'Non-Territory' },
                  ]}
                />
              </View>
              <View style={styles.filterItem}>
                <AppSelect
                  label="Foto"
                  placeholder="Semua"
                  selectedValue={filters.has_photo}
                  onSelect={value => setFilters({...filters, has_photo: value})}
                  options={[
                    { value: '', label: 'Semua' },
                    { value: 'true', label: 'Ada Foto' },
                    { value: 'false', label: 'Tanpa Foto' },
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
                  visit_type: '', has_photo: ''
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
            <Text style={styles.statLabel}>Total Kunjungan</Text>
            <Text style={styles.statValue}>{visits.length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Ada Foto</Text>
            <Text style={styles.statValue}>{visits.filter(v => v.photo_url).length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Tanpa Order</Text>
            <Text style={styles.statValue}>{visits.filter(v => !v.has_order).length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Non-Territory</Text>
            <Text style={styles.statValue}>{visits.filter(v => v.visit_type === 'non-territory').length}</Text>
          </View>
        </View>

        {/* Visits Table */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Daftar Kunjungan</Text>
          {visits.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>Tidak ada data kunjungan</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                <View style={styles.tableHeader}>
                  <Text style={[styles.tableCell, styles.cellDate, styles.tableHeaderText]}>Tanggal</Text>
                  <Text style={[styles.tableCell, styles.cellSales, styles.tableHeaderText]}>Sales</Text>
                  <Text style={[styles.tableCell, styles.cellOutlet, styles.tableHeaderText]}>Outlet</Text>
                  <Text style={[styles.tableCell, styles.cellTerritory, styles.tableHeaderText]}>Wilayah</Text>
                  <Text style={[styles.tableCell, styles.cellType, styles.tableHeaderText]}>Tipe</Text>
                  <Text style={[styles.tableCell, styles.cellOrder, styles.tableHeaderText]}>Order</Text>
                  <Text style={[styles.tableCell, styles.cellPhoto, styles.tableHeaderText]}>Foto</Text>
                  <Text style={[styles.tableCell, styles.cellReason, styles.tableHeaderText]}>Alasan</Text>
                  <Text style={[styles.tableCell, styles.cellLocation, styles.tableHeaderText]}>Lokasi</Text>
                  <Text style={[styles.tableCell, styles.cellAction, styles.tableHeaderText]}>Aksi</Text>
                </View>
                {visits.map(item => (
                  <View key={item.id} style={styles.tableRow}>
                    <Text style={[styles.tableCell, styles.cellDate]}>
                      {format(new Date(item.visit_date), 'dd MMM HH:mm')}
                    </Text>
                    <Text style={[styles.tableCell, styles.cellSales]}>{item.sales_name}</Text>
                    <View style={[styles.tableCell, styles.cellOutlet]}>
                      <Text style={styles.fontMedium}>{item.outlet_name}</Text>
                      <Text style={styles.outletCode}>{item.outlet_code}</Text>
                    </View>
                    <Text style={[styles.tableCell, styles.cellTerritory]}>{item.territory_name}</Text>
                    <View style={[styles.tableCell, styles.cellType]}>{getVisitTypeBadge(item.visit_type)}</View>
                    <View style={[styles.tableCell, styles.cellOrder]}>{getHasOrderBadge(item.has_order, item.order_id)}</View>
                    <View style={[styles.tableCell, styles.cellPhoto]}>
                      {item.photo_url ? (
                        <TouchableOpacity onPress={() => setImagePreview(item.photo_url!)}>
                          <ImageIcon size={18} color="#007AFF" />
                        </TouchableOpacity>
                      ) : (
                        <Text style={styles.noPhotoText}>-</Text>
                      )}
                    </View>
                    <Text style={[styles.tableCell, styles.cellReason]} numberOfLines={1}>
                      {item.reason || '-'}
                    </Text>
                    <View style={[styles.tableCell, styles.cellLocation]}>
                      {item.latitude != null && item.longitude != null && (
                        <TouchableOpacity
                          style={styles.iconButton}
                          onPress={() => Linking.openURL(
                            `https://maps.google.com/?q=${item.latitude},${item.longitude}`
                          )}
                        >
                          <MapPin size={18} color="#007AFF" />
                        </TouchableOpacity>
                      )}
                    </View>
                    <View style={[styles.tableCell, styles.cellAction]}>
                      <TouchableOpacity style={styles.iconButton} onPress={() => setSelectedVisit(item)}>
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

      {/* Visit Detail Modal */}
      <Modal
        visible={!!selectedVisit}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedVisit(null)}
      >
        {selectedVisit && (
          <View style={styles.modalOverlay}>
            <View style={styles.modal}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Detail Kunjungan: {selectedVisit.outlet_name}</Text>
                <TouchableOpacity onPress={() => setSelectedVisit(null)}>
                  <X size={22} color="#999" />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalContent}>
                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Sales</Text>
                    <Text style={styles.detailValue}>{selectedVisit.sales_name}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Outlet</Text>
                    <Text style={styles.detailValue}>{selectedVisit.outlet_name}</Text>
                    <Text style={styles.detailSubtitle}>{selectedVisit.outlet_code}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Wilayah</Text>
                    <Text style={styles.detailValue}>{selectedVisit.territory_name}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Tanggal</Text>
                    <Text style={styles.detailValue}>
                      {format(new Date(selectedVisit.visit_date), 'dd MMMM yyyy HH:mm')}
                    </Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Tipe Kunjungan</Text>
                    <View style={styles.badgeRow}>{getVisitTypeBadge(selectedVisit.visit_type)}</View>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Status Order</Text>
                    <View style={styles.badgeRow}>{getHasOrderBadge(selectedVisit.has_order, selectedVisit.order_id)}</View>
                  </View>
                </View>

                {selectedVisit.photo_url && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Foto Kunjungan</Text>
                    <Image
                      source={{ uri: selectedVisit.photo_url }}
                      style={styles.photoImage}
                      resizeMode="contain"
                    />
                  </View>
                )}

                {selectedVisit.reason && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Alasan</Text>
                    <View style={styles.reasonBox}>
                      <Text style={styles.reasonText}>{selectedVisit.reason}</Text>
                    </View>
                  </View>
                )}

                {selectedVisit.latitude != null && selectedVisit.longitude != null && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Lokasi GPS</Text>
                    <Text style={styles.gpsValue}>
                      {selectedVisit.latitude.toFixed(6)}, {selectedVisit.longitude.toFixed(6)}
                    </Text>
                    <TouchableOpacity
                      style={styles.mapButton}
                      onPress={() => Linking.openURL(
                        `https://maps.google.com/?q=${selectedVisit.latitude},${selectedVisit.longitude}`
                      )}
                    >
                      <MapPin size={18} color="#fff" />
                      <Text style={styles.mapButtonText}>Buka di Google Maps</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            </View>
          </View>
        )}
      </Modal>

      {/* Image Preview Modal */}
      <Modal
        visible={!!imagePreview}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setImagePreview(null)}
      >
        {imagePreview && (
          <TouchableOpacity
            style={styles.imageModalOverlay}
            activeOpacity={1}
            onPress={() => setImagePreview(null)}
          >
            <Image source={{ uri: imagePreview }} style={styles.imagePreview} resizeMode="contain" />
          </TouchableOpacity>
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
  applyButton: { alignSelf: 'center', backgroundColor: '#007AFF', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 10 },
  applyButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  statsGrid: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  statCard: { flex: 1, backgroundColor: '#fff', borderRadius: 10, padding: 12, alignItems: 'center' },
  statLabel: { fontSize: 10, color: '#999' },
  statValue: { fontSize: 20, fontWeight: '700', color: '#111', marginTop: 2 },
  card: { backgroundColor: '#fff', borderRadius: 12, margin: 16, padding: 12 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#111', marginBottom: 8 },
  emptyContainer: { padding: 32, alignItems: 'center' },
  emptyText: { color: '#999', fontSize: 14 },
  tableHeader: { flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#eee', paddingBottom: 8 },
  tableHeaderText: { fontWeight: '700', fontSize: 11, color: '#666' },
  tableRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f5f5f5', paddingVertical: 8 },
  tableCell: { fontSize: 12, color: '#333', paddingRight: 10 },
  cellDate: { width: 100 },
  cellSales: { width: 110 },
  cellOutlet: { width: 160 },
  cellTerritory: { width: 110 },
  cellType: { width: 140 },
  cellOrder: { width: 110 },
  cellPhoto: { width: 50 },
  cellReason: { width: 160 },
  cellLocation: { width: 50 },
  cellAction: { width: 60 },
  fontMedium: { fontWeight: '600', fontSize: 12 },
  outletCode: { fontSize: 10, color: '#999', marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  badgeText: { fontSize: 9, fontWeight: '700', color: '#fff' },
  badgeRoute: { backgroundColor: '#111' },
  badgeNonRoute: { backgroundColor: '#E53935' },
  badgeNonTerritory: { backgroundColor: '#9C27B0' },
  badgeDefault: { backgroundColor: '#999' },
  badgeCash: { backgroundColor: '#34C759' },
  noPhotoText: { color: '#999' },
  iconButton: { padding: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modal: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '85%' },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#111', flex: 1 },
  modalBody: { padding: 16 },
  modalContent: { paddingBottom: 40 },
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  detailItem: { width: '47%' },
  detailLabel: { fontSize: 10, color: '#999', textTransform: 'uppercase' },
  detailValue: { fontSize: 14, fontWeight: '600', color: '#111', marginTop: 2 },
  detailSubtitle: { fontSize: 11, color: '#999', marginTop: 2 },
  badgeRow: { marginTop: 4 },
  section: { marginTop: 20 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#111', marginBottom: 8 },
  photoImage: { width: '100%', height: 220, borderRadius: 10, backgroundColor: '#f0f0f0' },
  reasonBox: { backgroundColor: '#f9f9f9', borderRadius: 10, padding: 12 },
  reasonText: { fontSize: 13, color: '#333' },
  gpsValue: { fontSize: 12, fontFamily: 'monospace', color: '#333' },
  mapButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center',
    backgroundColor: '#007AFF', borderRadius: 10, paddingVertical: 10, marginTop: 8,
  },
  mapButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  imageModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' },
  imagePreview: { width: '90%', height: '80%' },
});