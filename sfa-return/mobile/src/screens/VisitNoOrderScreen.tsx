import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Alert,
  KeyboardAvoidingView, Platform, ScrollView, SafeAreaView,
  ActivityIndicator
} from 'react-native';
import { ImagePicker } from 'react-native-image-picker';
import { useStore } from '../store';
import { collections, Visit } from '../db';
import { api } from '../services/api';
import { syncService } from '../services/sync';
import { locationService } from '../services/location';
import { format } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

interface RouteParams {
  outlet: any;
  isNonTerritory?: boolean;
}

const REASON_OPTIONS = [
  'Stok masih banyak',
  'Harga terlalu mahal',
  'Outlet tutup',
  'Pemilik tidak ada',
  'Produk tidak sesuai',
  'Kompetitor harga lebih murah',
  'Lainnya',
];

export const VisitNoOrderScreen: React.FC<{ route: { params: RouteParams } }> = ({ route, navigation }) => {
  const { outlet, isNonTerritory } = route.params;
  const { user } = useStore();

  const [selectedReason, setSelectedReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [gpsLocation, setGpsLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  useEffect(() => {
    captureGPS();
  }, []);

  const captureGPS = async () => {
    setGpsLoading(true);
    try {
      const location = await locationService.getCurrentLocation({ enableHighAccuracy: true });
      setGpsLocation(location);
    } catch (error) {
      console.error('GPS Error:', error);
    } finally {
      setGpsLoading(false);
    }
  };

  const pickPhoto = async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    if (!result.canceled && result.assets && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const pickPhotoFromLibrary = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    if (!result.canceled && result.assets && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const handleSubmit = async () => {
    const finalReason = selectedReason === 'Lainnya' ? customReason : selectedReason;
    
    if (!finalReason.trim()) {
      Alert.alert('Error', 'Alasan wajib diisi');
      return;
    }

    if (!photoUri) {
      Alert.alert('Error', 'Foto wajib diambil');
      return;
    }

    if (!gpsLocation) {
      Alert.alert('Error', 'Lokasi GPS belum tersedia. Tunggu sebentar.');
      return;
    }

    setLoading(true);
    try {
      // Upload photo
      let photoUrl = '';
      try {
        photoUrl = await api.uploadPhoto(photoUri);
      } catch (error) {
        console.error('Photo upload failed:', error);
        // Continue without photo URL
      }

      // Save visit to local DB
      const visitId = uuidv4();
      const visitDate = new Date();
      const visitType = isNonTerritory ? 'non-territory' : 'actual-non-route';

      await database.write(async () => {
        await collections.visits.create(v => {
          v.id = visitId;
          v.salesId = user!.id;
          v.outletId = outlet.id;
          v.visitDate = visitDate;
          v.visitType = visitType;
          v.hasOrder = false;
          v.orderId = null;
          v.photoUrl = photoUrl;
          v.reason = finalReason;
          v.latitude = gpsLocation.latitude;
          v.longitude = gpsLocation.longitude;
          v.synced = false;
        });

        // Also save photo record
        await collections.photos.create(p => {
          p.visitId = visitId;
          p.localUri = photoUri;
          p.serverUrl = photoUrl;
          p.synced = false;
        });
      });

      // Trigger sync
      syncService.syncAll();

      Alert.alert('Berhasil', 'Kunjungan tersimpan. Akan tersinkronisasi saat online.');
      navigation.goBack();
    } catch (error) {
      console.error('Submit visit error:', error);
      Alert.alert('Error', 'Gagal menyimpan kunjungan');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Outlet Info */}
          <View style={styles.outletCard}>
            <View style={styles.outletHeader}>
              <View>
                <Text style={styles.outletName}>{outlet.name}</Text>
                <Text style={styles.outletCode}>{outlet.code}</Text>
              </View>
              <View style={[
                styles.typeBadge,
                { backgroundColor: isNonTerritory ? '#FF3B30' : '#FF9500' }
              ]}>
                <Text style={styles.typeBadgeText}>
                  {isNonTerritory ? '● NON-TERRITORY' : '● NON-ROUTE'}
                </Text>
              </View>
            </View>
            {outlet.address && (
              <Text style={styles.outletAddress}>{outlet.address}</Text>
            )}
          </View>

          {/* GPS Status */}
          <View style={styles.gpsCard}>
            <View style={styles.gpsRow}>
              <Text style={styles.gpsLabel}>Lokasi Sales:</Text>
              {gpsLoading ? (
                <ActivityIndicator size="small" color="#007AFF" />
              ) : gpsLocation ? (
                <Text style={styles.gpsValue}>
                  {gpsLocation.latitude.toFixed(6)}, {gpsLocation.longitude.toFixed(6)}
                </Text>
              ) : (
                <Text style={[styles.gpsValue, { color: '#FF3B30' }]}>Mengambil lokasi...</Text>
              )}
            </View>
            <TouchableOpacity style={styles.refreshGpsButton} onPress={captureGPS}>
              <Text style={styles.refreshGpsText}>⟳ Ambil Ulang GPS</Text>
            </TouchableOpacity>
          </View>

          {/* Photo Section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Foto Kunjungan (Wajib)</Text>
            
            {photoUri ? (
              <View style={styles.photoPreview}>
                <ImagePreview 
                  uri={photoUri} 
                  onRetake={pickPhoto}
                  onRemove={() => setPhotoUri(null)}
                />
              </View>
            ) : (
              <View style={styles.photoPlaceholder}>
                <TouchableOpacity style={styles.cameraButton} onPress={pickPhoto}>
                  <Text style={styles.cameraButtonText}>📷 Ambil Foto</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.galleryButton} onPress={pickPhotoFromLibrary}>
                  <Text style={styles.galleryButtonText}>📁 Pilih dari Galeri</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Reason Section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Alasan Tidak Order (Wajib)</Text>
            
            <View style={styles.reasonOptions}>
              {REASON_OPTIONS.map((reason) => (
                <TouchableOpacity
                  key={reason}
                  style={[
                    styles.reasonOption,
                    selectedReason === reason && styles.reasonOptionSelected
                  ]}
                  onPress={() => {
                    setSelectedReason(reason);
                    if (reason !== 'Lainnya') setCustomReason('');
                  }}
                >
                  <Text style={[
                    styles.reasonOptionText,
                    selectedReason === reason && styles.reasonOptionTextSelected
                  ]}>{reason}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {selectedReason === 'Lainnya' && (
              <TextInput
                style={styles.customReasonInput}
                placeholder="Tulis alasan lain..."
                value={customReason}
                onChangeText={setCustomReason}
                multiline
                numberOfLines={3}
              />
            )}

            {!selectedReason && (
              <Text style={styles.requiredText}>* Pilih atau masukkan alasan</Text>
            )}
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitButton, loading && styles.submitButtonDisabled]}
            onPress={handleSubmit}
            disabled={loading || !selectedReason || !photoUri || !gpsLocation}
          >
            {loading ? (
              <ActivityIndicator size="large" color="#fff" />
            ) : (
              <Text style={styles.submitButtonText}>SIMPAN KUNJUNGAN</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
};

const ImagePreview: React.FC<{
  uri: string;
  onRetake: () => void;
  onRemove: () => void;
}> = ({ uri, onRetake, onRemove }) => (
  <View style={styles.photoPreviewContainer}>
    <ImagePreviewWrapper>
      <ImagePreviewImage source={{ uri }} />
      <View style={styles.photoActions}>
        <TouchableOpacity style={styles.photoActionButton} onPress={onRetake}>
          <Text style={styles.photoActionText}>📷 Retake</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.photoActionButton, styles.photoActionRemove]} onPress={onRemove}>
          <Text style={styles.photoActionText}>🗑 Hapus</Text>
        </TouchableOpacity>
      </View>
    </ImagePreviewWrapper>
  </View>
);

const ImagePreviewWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <View style={styles.imageWrapper}>{children}</View>
);

const ImagePreviewImage: React.FC<{ source: { uri: string } }> = ({ source }) => (
  <ImagePreviewImageView style={styles.imagePreviewImage} source={source} />
);

const ImagePreviewImageView = require('react-native').Image;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  outletCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  outletHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  outletName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  outletCode: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  typeBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  outletAddress: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  gpsCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  gpsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  gpsLabel: {
    fontSize: 14,
    color: '#666',
  },
  gpsValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#333',
    fontFamily: 'monospace',
  },
  refreshGpsButton: {
    padding: 8,
    backgroundColor: '#e8f0fe',
    borderRadius: 6,
    alignItems: 'center',
  },
  refreshGpsText: {
    color: '#007AFF',
    fontWeight: '600',
    fontSize: 13,
  },
  section: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 12,
  },
  photoPreviewContainer: {
    position: 'relative',
  },
  imageWrapper: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
  },
  photoPreviewImage: {
    width: '100%',
    height: 200,
  },
  photoActions: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: 12,
    gap: 8,
  },
  photoActionButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  photoActionText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 12,
  },
  photoActionRemove: {
    backgroundColor: '#FF3B30',
  },
  photoPlaceholder: {
    gap: 8,
  },
  cameraButton: {
    padding: 16,
    backgroundColor: '#e8f0fe',
    borderRadius: 8,
    alignItems: 'center',
  },
  cameraButtonText: {
    color: '#007AFF',
    fontWeight: '600',
    fontSize: 14,
  },
  galleryButton: {
    padding: 16,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    alignItems: 'center',
  },
  galleryButtonText: {
    color: '#666',
    fontWeight: '600',
    fontSize: 14,
  },
  reasonOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  reasonOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#f5f5f5',
    borderRadius: 20,
  },
  reasonOptionSelected: {
    backgroundColor: '#007AFF',
  },
  reasonOptionText: {
    fontSize: 12,
    color: '#333',
    fontWeight: '500',
  },
  reasonOptionTextSelected: {
    color: '#fff',
  },
  customReasonInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  requiredText: {
    color: '#FF3B30',
    fontSize: 12,
    marginTop: 8,
  },
  submitButton: {
    marginTop: 8,
    padding: 16,
    backgroundColor: '#007AFF',
    borderRadius: 8,
    alignItems: 'center',
  },
  submitButtonDisabled: {
    backgroundColor: '#ccc',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});