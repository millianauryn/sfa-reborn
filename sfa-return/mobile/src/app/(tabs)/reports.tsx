import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Download, Users, MapPin, FileSpreadsheet, FileText } from 'lucide-react-native';
import { useStore } from '../../store';
import { api } from '../../services/api';
import { format } from 'date-fns';
import { AppSelect } from '../../components/AppSelect';

interface SalesPerformance {
  sales_id: number;
  sales_name: string;
  principal_name: string;
  territory_name: string;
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

interface TerritoryReport {
  territory_id: number;
  territory_name: string;
  total_sales: number;
  total_outlets: number;
  call_plan_total: number;
  visit_total: number;
  visit_coverage: number;
  ec_total: number;
  total_value: number;
}

interface FilterState {
  start_date: string;
  end_date: string;
  sales_id: string;
  territory_id: string;
}

export default function ReportsScreen() {
  const { user } = useStore();
  const [performance, setPerformance] = useState<SalesPerformance[]>([]);
  const [territoryReport, setTerritoryReport] = useState<TerritoryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportLoading, setExportLoading] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(new Date(), 'yyyy-MM-dd'),
    sales_id: '',
    territory_id: '',
  });
  const [sales, setSales] = useState<Array<{id: number, name: string}>>([]);
  const [territories, setTerritories] = useState<Array<{id: number, name: string}>>([]);
  const [activeTab, setActiveTab] = useState<'sales' | 'territory'>('sales');

  const canExport = !!user;

  useEffect(() => {
    fetchFilterOptions();
  }, []);

  useEffect(() => {
    fetchData();
  }, [filters, activeTab]);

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
      if (activeTab === 'sales') {
        const data = await api.get('/admin/reports/performance', { params: cleanParams() });
        setPerformance(Array.isArray(data) ? data : []);
      } else {
        const data = await api.get('/admin/reports/territory', { params: cleanParams() });
        setTerritoryReport(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error('Failed to fetch reports:', error);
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
      const endpoint = activeTab === 'sales'
        ? '/admin/export/performance'
        : '/admin/export/territory';

      const file = await api.exportGet(endpoint, cleanParams(), fmt);
      const dateStr = format(new Date(), 'yyyyMMdd');
      const fileUri = `${FileSystem.cacheDirectory}${activeTab}-report-${dateStr}.${file.ext}`;
      await FileSystem.writeAsStringAsync(fileUri, file.data, {
        encoding: file.encoding === 'base64' ? FileSystem.EncodingType.Base64 : FileSystem.EncodingType.UTF8,
      });
      await Sharing.shareAsync(fileUri, {
        mimeType: fmt === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: 'Export Laporan',
      });
    } catch (error: any) {
      console.error('Export failed:', error);
      alert(`Gagal export: ${error.message}`);
    } finally {
      setExportLoading(false);
    }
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
            <Text style={styles.headerTitle}>Laporan Performa</Text>
            <Text style={styles.headerSubtitle}>Analisis performa sales dan wilayah</Text>
          </View>
        </View>

        {/* Filters */}
        <View style={styles.filterCard}>
          <View style={styles.filterGrid}>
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
            <TouchableOpacity
              style={styles.resetButton}
              onPress={() => setFilters({
                start_date: format(new Date(), 'yyyy-MM-dd'),
                end_date: format(new Date(), 'yyyy-MM-dd'),
                sales_id: '',
                territory_id: '',
              })}
            >
              <Text style={styles.resetButtonText}>Reset Filter</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tab Navigation */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'sales' && styles.tabButtonActive]}
            onPress={() => setActiveTab('sales')}
          >
            <Users size={20} color={activeTab === 'sales' ? '#fff' : '#333'} />
            <Text style={[styles.tabButtonText, activeTab === 'sales' && styles.tabButtonTextActive]}>
              Performa Sales
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'territory' && styles.tabButtonActive]}
            onPress={() => setActiveTab('territory')}
          >
            <MapPin size={20} color={activeTab === 'territory' ? '#fff' : '#333'} />
            <Text style={[styles.tabButtonText, activeTab === 'territory' && styles.tabButtonTextActive]}>
              Per Wilayah
            </Text>
          </TouchableOpacity>
        </View>

        {/* Sales Performance Table */}
        {activeTab === 'sales' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Performa Sales ({performance.length})</Text>
              {canExport && (
                <View style={styles.cardActions}>
                  <TouchableOpacity style={styles.exportButton} onPress={() => handleExport('csv')} disabled={exportLoading}>
                    <FileText size={18} color="#007AFF" />
                    <Text style={styles.exportButtonText}>CSV</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.exportButton} onPress={() => handleExport('excel')} disabled={exportLoading}>
                    <FileSpreadsheet size={18} color="#007AFF" />
                    <Text style={styles.exportButtonText}>Excel</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
            {performance.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>Tidak ada data</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={styles.tableHeader}>
                    <Text style={[styles.headerCell, styles.cellName, styles.tableHeaderText]}>Sales</Text>
                    <Text style={[styles.headerCell, styles.cellPrincipal, styles.tableHeaderText]}>Principal</Text>
                    <Text style={[styles.headerCell, styles.cellTerritory, styles.tableHeaderText]}>Wilayah</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Call Plan</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Visit Route</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Visit Non-Route</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Coverage %</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>EC Route</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>EC Non-Route</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>EC Rate %</Text>
                    <Text style={[styles.headerCell, styles.cellValue, styles.tableHeaderText]}>Total Nilai</Text>
                  </View>
                  {performance.map(p => (
                    <View key={p.sales_id} style={styles.tableRow}>
                      <Text style={[styles.cellName, styles.cellFontMedium]}>{p.sales_name}</Text>
                      <Text style={[styles.cellPrincipal, styles.cell]}>{p.principal_name}</Text>
                      <Text style={[styles.cellTerritory, styles.cell]}>{p.territory_name}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{p.call_plan_total}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{p.visit_route}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{p.visit_non_route}</Text>
                      <Text style={[styles.cellNum, styles.cellFontMedium]}>{p.visit_coverage.toFixed(1)}%</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{p.ec_route}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{p.ec_non_route}</Text>
                      <Text style={[styles.cellNum, styles.cellFontMedium]}>{p.ec_rate.toFixed(1)}%</Text>
                      <Text style={[styles.cellValue, styles.cellFontMedium]}>Rp {p.total_value.toLocaleString('id-ID')}</Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        )}

        {/* Territory Report Table */}
        {activeTab === 'territory' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Laporan per Wilayah ({territoryReport.length})</Text>
              {canExport && (
                <View style={styles.cardActions}>
                  <TouchableOpacity style={styles.exportButton} onPress={() => handleExport('csv')} disabled={exportLoading}>
                    <FileText size={18} color="#007AFF" />
                    <Text style={styles.exportButtonText}>CSV</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.exportButton} onPress={() => handleExport('excel')} disabled={exportLoading}>
                    <FileSpreadsheet size={18} color="#007AFF" />
                    <Text style={styles.exportButtonText}>Excel</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
            {territoryReport.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>Tidak ada data</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={styles.tableHeader}>
                    <Text style={[styles.headerCell, styles.cellName, styles.tableHeaderText]}>Wilayah</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Total Sales</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Total Outlet</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Call Plan</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Visit</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Coverage %</Text>
                    <Text style={[styles.headerCell, styles.cellNum, styles.tableHeaderText]}>Total EC</Text>
                    <Text style={[styles.headerCell, styles.cellValue, styles.tableHeaderText]}>Total Nilai</Text>
                  </View>
                  {territoryReport.map(t => (
                    <View key={t.territory_id} style={styles.tableRow}>
                      <Text style={[styles.cellName, styles.cellFontMedium]}>{t.territory_name}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{t.total_sales}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{t.total_outlets}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{t.call_plan_total}</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{t.visit_total}</Text>
                      <Text style={[styles.cellNum, styles.cellFontMedium]}>{t.visit_coverage.toFixed(1)}%</Text>
                      <Text style={[styles.cellNum, styles.cell]}>{t.ec_total}</Text>
                      <Text style={[styles.cellValue, styles.cellFontMedium]}>Rp {t.total_value.toLocaleString('id-ID')}</Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        )}
      </ScrollView>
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
  filterCard: { backgroundColor: '#fff', borderRadius: 12, marginHorizontal: 16, padding: 16 },
  filterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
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
  tabContainer: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  tabButton: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#fff', borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: '#ddd',
  },
  tabButtonActive: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
  tabButtonText: { color: '#333', fontWeight: '600', fontSize: 13 },
  tabButtonTextActive: { color: '#fff' },
  card: { backgroundColor: '#fff', borderRadius: 12, margin: 16, padding: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#111' },
  cardActions: { flexDirection: 'row', gap: 8 },
  exportButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E5F1FF', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6,
  },
  exportButtonText: { color: '#007AFF', fontWeight: '600', fontSize: 12 },
  emptyContainer: { padding: 32, alignItems: 'center' },
  emptyText: { color: '#999', fontSize: 14 },
  tableHeader: { flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#eee', paddingBottom: 8 },
  tableHeaderText: { fontWeight: '700', fontSize: 11, color: '#666' },
  headerCell: { paddingRight: 10 },
  tableRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f5f5f5', paddingVertical: 8 },
  cell: { fontSize: 12, color: '#333' },
  cellFontMedium: { fontSize: 12, fontWeight: '600', color: '#111' },
  cellName: { width: 130 },
  cellPrincipal: { width: 110 },
  cellTerritory: { width: 100 },
  cellNum: { width: 110 },
  cellValue: { width: 140 },
});