import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useStore } from '../../store';
import { api } from '../../services/api';
import { format } from 'date-fns';
import {
  Download, FileSpreadsheet, FileText, Calendar,
  ShoppingCart, ClipboardList, BarChart3, MapPin,
  AlertCircle, CheckCircle,
} from 'lucide-react-native';

interface ExportConfig {
  endpoint: string;
  label: string;
  icon: React.ReactNode;
  description: string;
  filters: Record<string, string>;
}

const EXPORT_CONFIGS: ExportConfig[] = [
  {
    endpoint: '/admin/export/orders',
    label: 'Data Order (EC)',
    icon: <ShoppingCart size={24} color="#007AFF" />,
    description: 'Export data order entry call dari sales',
    filters: {
      start_date: '',
      end_date: '',
      sales_id: '',
      territory_id: '',
      order_type: '',
      payment_method: '',
    },
  },
  {
    endpoint: '/admin/export/visits',
    label: 'Data Kunjungan (Visit)',
    icon: <ClipboardList size={24} color="#007AFF" />,
    description: 'Export data kunjungan sales ke outlet (termasuk foto)',
    filters: {
      start_date: '',
      end_date: '',
      sales_id: '',
      territory_id: '',
      visit_type: '',
      has_photo: '',
    },
  },
  {
    endpoint: '/admin/export/performance',
    label: 'Laporan Performa Sales',
    icon: <BarChart3 size={24} color="#007AFF" />,
    description: 'Export rekap performa sales (EC rate, coverage, dll)',
    filters: {
      start_date: '',
      end_date: '',
      sales_id: '',
      territory_id: '',
    },
  },
  {
    endpoint: '/admin/export/territory',
    label: 'Laporan per Wilayah',
    icon: <MapPin size={24} color="#007AFF" />,
    description: 'Export rekap order dan kunjungan per wilayah',
    filters: {
      start_date: '',
      end_date: '',
      territory_id: '',
    },
  },
];

export default function ExportCenterScreen() {
  const { user } = useStore();
  const [exportLoading, setExportLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canExport = !!user;
  const availableExports = canExport ? EXPORT_CONFIGS : [];

  const handleExport = async (config: ExportConfig, fmt: 'csv' | 'excel') => {
    setExportLoading(config.endpoint + fmt);
    setMessage(null);

    try {
      const params: Record<string, string> = {};
      Object.entries(config.filters).forEach(([key, value]) => {
        if (value) params[key] = value;
      });

      const file = await api.exportGet(config.endpoint, params, fmt);

      const dateStr = format(new Date(), 'yyyyMMdd');
      const filename = `${config.label.toLowerCase().replace(/\s+/g, '-')}-${dateStr}.${file.ext}`;
      const fileUri = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, file.data, {
        encoding: file.encoding === 'base64' ? FileSystem.EncodingType.Base64 : FileSystem.EncodingType.UTF8,
      });
      await Sharing.shareAsync(fileUri, {
        mimeType: fmt === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: 'Export Data',
      });

      setMessage({ type: 'success', text: `Berhasil export ${config.label} (${fmt.toUpperCase()})` });
    } catch (error: any) {
      console.error('Export failed:', error);
      setMessage({
        type: 'error',
        text: error.message || `Gagal export ${config.label}`,
      });
    } finally {
      setExportLoading(null);
    }
  };

  const isExporting = (config: ExportConfig, fmt: 'csv' | 'excel') =>
    exportLoading === config.endpoint + fmt;

  const renderQuickButton = (config: ExportConfig, fmt: 'csv' | 'excel', style: 'primary' | 'secondary') => {
    const busy = isExporting(config, fmt);
    return (
      <TouchableOpacity
        style={style === 'primary' ? styles.quickBtnPrimary : styles.quickBtnSecondary}
        onPress={() => handleExport(config, fmt)}
        disabled={!!exportLoading}
      >
        <Download size={20} color={style === 'primary' ? '#fff' : '#34C759'} />
        <Text style={style === 'primary' ? styles.quickBtnTextPrimary : styles.quickBtnTextSecondary}>
          {busy ? 'Mengexport...' : `${config.label} (${fmt.toUpperCase()})`}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.cardsContainer}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Export Center</Text>
          <Text style={styles.headerSubtitle}>Download data dalam format CSV atau Excel</Text>
        </View>

        {message && (
          <View style={[styles.messageBanner, message.type === 'success' ? styles.messageSuccess : styles.messageError]}>
            {message.type === 'success'
              ? <CheckCircle size={18} color="#34C759" />
              : <AlertCircle size={18} color="#FF3B30" />}
            <Text style={styles.messageText}>{message.text}</Text>
          </View>
        )}

        {/* Export Cards */}
        {availableExports.map(exp => (
          <View key={exp.endpoint} style={styles.exportCard}>
            <View style={styles.cardIconContainer}>{exp.icon}</View>
            <Text style={styles.cardTitle}>{exp.label}</Text>
            <Text style={styles.cardDescription}>{exp.description}</Text>
            <View style={styles.cardActions}>
              <TouchableOpacity
                style={styles.exportBtnPrimary}
                onPress={() => handleExport(exp, 'csv')}
                disabled={!!exportLoading}
              >
                <FileText size={18} color="#007AFF" />
                <Text style={styles.exportBtnText}>CSV</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.exportBtnSecondary}
                onPress={() => handleExport(exp, 'excel')}
                disabled={!!exportLoading}
              >
                <FileSpreadsheet size={18} color="#34C759" />
                <Text style={styles.exportBtnTextSecondary}>Excel</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* Quick Export Buttons */}
        <View style={styles.quickExportCard}>
          <Text style={styles.cardTitle}>Quick Export</Text>
          <View style={styles.quickExportGrid}>
            {canExport && renderQuickButton(EXPORT_CONFIGS[0], 'csv', 'primary')}
            {canExport && renderQuickButton(EXPORT_CONFIGS[0], 'excel', 'secondary')}
            {canExport && renderQuickButton(EXPORT_CONFIGS[1], 'csv', 'primary')}
            {canExport && renderQuickButton(EXPORT_CONFIGS[1], 'excel', 'secondary')}
            {canExport && renderQuickButton(EXPORT_CONFIGS[2], 'excel', 'primary')}
          </View>
        </View>

        {/* Guide */}
        <View style={styles.guideCard}>
          <Text style={styles.cardTitle}>Panduan Export</Text>
          <View style={styles.guideGrid}>
            <View style={styles.guideItem}>
              <FileText size={20} color="#999" />
              <Text style={styles.guideTitle}>Format CSV</Text>
              <Text style={styles.guideText}>
                • File teks sederhana, bisa dibuka di Excel atau Google Sheets{'\n'}
                • Ukuran file kecil, cocok untuk data besar{'\n'}
                • Tidak mendukung formatting
              </Text>
            </View>
            <View style={styles.guideItem}>
              <FileSpreadsheet size={20} color="#999" />
              <Text style={styles.guideTitle}>Format Excel (.xlsx)</Text>
              <Text style={styles.guideText}>
                • Presisi tinggi untuk angka dan tanggal{'\n'}
                • Cocok untuk laporan dan analisis lanjutan{'\n'}
                • Mendukung formatting dasar
              </Text>
            </View>
            <View style={styles.guideItem}>
              <Calendar size={20} color="#999" />
              <Text style={styles.guideTitle}>Tips Filter Tanggal</Text>
              <Text style={styles.guideText}>
                • Gunakan rentang tanggal yang spesifik untuk performa lebih cepat{'\n'}
                • Format: YYYY-MM-DD (contoh: 2026-01-15){'\n'}
                • Kosongkan untuk export semua data{'\n'}
                • Filter sales/wilayah untuk data spesifik tim
              </Text>
            </View>
            <View style={styles.guideItem}>
              <AlertCircle size={20} color="#999" />
              <Text style={styles.guideTitle}>Catatan Penting</Text>
              <Text style={styles.guideText}>
                • Export data besar (lebih dari 10k baris) butuh waktu beberapa detik{'\n'}
                • Data foto tidak di-export (hanya URL foto){'\n'}
                • Pastikan koneksi internet stabil saat export{'\n'}
                • Data real-time dari database (bukan cache)
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  cardsContainer: { padding: 16, paddingBottom: 40 },
  header: { marginBottom: 16 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: '#111' },
  headerSubtitle: { fontSize: 12, color: '#666', marginTop: 2 },
  messageBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 10, padding: 12, marginBottom: 12,
  },
  messageSuccess: { backgroundColor: '#E8F8EE' },
  messageError: { backgroundColor: '#FFEBEE' },
  messageText: { flex: 1, fontSize: 13, color: '#333' },
  exportCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12 },
  cardIconContainer: {
    width: 48, height: 48, borderRadius: 12, backgroundColor: '#E5F1FF',
    alignItems: 'center', justifyContent: 'center', marginBottom: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#111' },
  cardDescription: { fontSize: 12, color: '#666', marginTop: 2 },
  cardActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  exportBtnPrimary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#E5F1FF', borderRadius: 8, paddingVertical: 10,
  },
  exportBtnSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#E8F8EE', borderRadius: 8, paddingVertical: 10,
  },
  exportBtnText: { color: '#007AFF', fontWeight: '600', fontSize: 13 },
  exportBtnTextSecondary: { color: '#34C759', fontWeight: '600', fontSize: 13 },
  quickExportCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12 },
  quickExportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  quickBtnPrimary: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#007AFF', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12,
  },
  quickBtnSecondary: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#E8F8EE', borderWidth: 1, borderColor: '#34C759',
    borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12,
  },
  quickBtnTextPrimary: { color: '#fff', fontWeight: '600', fontSize: 12 },
  quickBtnTextSecondary: { color: '#34C759', fontWeight: '600', fontSize: 12 },
  guideCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16 },
  guideGrid: { marginTop: 8 },
  guideItem: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: '#111' },
  guideText: { fontSize: 12, color: '#666', marginTop: 4, lineHeight: 18 },
});