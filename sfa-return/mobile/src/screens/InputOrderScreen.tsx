import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, FlatList,
  Alert, Modal, TextInput, KeyboardAvoidingView, Platform,
  ScrollView, SafeAreaView
} from 'react-native';
import { useStore } from '../store';
import { collections, Product, Order, OrderItem } from '../db';
import { api } from '../services/api';
import { syncService } from '../services/sync';
import { locationService } from '../services/location';
import { format } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

interface RouteParams {
  outlet: any;
  isCallPlan: boolean;
}

export const InputOrderScreen: React.FC<{ route: { params: RouteParams } }> = ({ route, navigation }) => {
  const { outlet, isCallPlan } = route.params;
  const { 
    user, 
    currentOrderItems, 
    addOrderItem, 
    removeOrderItem, 
    updateOrderItem,
    clearOrderItems,
    products 
  } = useStore();

  const [loading, setLoading] = useState(false);
  const [gpsLocation, setGpsLocation] = useState<{ sales: any; customer: any } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'kredit'>('cash');
  const [searchText, setSearchText] = useState('');
  const [showProductModal, setShowProductModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalQty, setModalQty] = useState({ karton: 0, box: 0, pcs: 0 });

  useEffect(() => {
    captureGPS();
  }, []);

  const captureGPS = async () => {
    setGpsLoading(true);
    try {
      const location = await locationService.getDualLocation(
        outlet.latitude,
        outlet.longitude
      );
      setGpsLocation(location);
    } catch (error) {
      console.error('GPS Error:', error);
      Alert.alert('GPS', 'Gagal mendapatkan lokasi. Pastikan GPS aktif.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleAddProduct = (product: Product) => {
    setSelectedProduct(product);
    setModalQty({ karton: 0, box: 0, pcs: 0 });
    setShowProductModal(true);
  };

  const confirmAddProduct = () => {
    if (!selectedProduct) return;
    
    const { karton, box, pcs } = modalQty;
    if (karton === 0 && box === 0 && pcs === 0) {
      Alert.alert('Error', 'Masukkan minimal 1 quantity');
      return;
    }

    const existingItem = currentOrderItems.find(item => item.productId === selectedProduct!.id);
    
    if (existingItem) {
      updateOrderItem(selectedProduct.id, {
        karton: existingItem.qtyKarton + karton,
        box: existingItem.qtyBox + box,
        pcs: existingItem.pcs + pcs,
      });
    } else {
      addOrderItem({
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        priceKarton: selectedProduct.priceKarton,
        priceBox: selectedProduct.priceBox,
        pricePcs: selectedProduct.pricePcs,
        qtyKarton: karton,
        qtyBox: box,
        qtyPcs: pcs,
        subtotal: calculateSubtotal(selectedProduct, { karton, box, pcs }),
      });
    }

    setShowProductModal(false);
    setSelectedProduct(null);
  };

  const calculateSubtotal = (product: Product, qty: { karton: number; box: number; pcs: number }) => {
    return qty.karton * product.priceKarton + qty.box * product.priceBox + qty.pcs * product.pricePcs;
  };

  const calculateTotal = useCallback(() => {
    return currentOrderItems.reduce((sum, item) => sum + item.subtotal, 0);
  }, [currentOrderItems]);

  const handleSubmitOrder = async () => {
    if (currentOrderItems.length === 0) {
      Alert.alert('Error', 'Tambah minimal 1 produk');
      return;
    }

    if (!gpsLocation) {
      Alert.alert('Error', 'Lokasi GPS belum tersedia. Tunggu sebentar.');
      return;
    }

    Alert.alert(
      'Konfirmasi Order',
      `Outlet: ${outlet.name}\nTotal: Rp ${calculateTotal().toLocaleString('id-ID')}\nPembayaran: ${paymentMethod.toUpperCase()}\n\nLanjutkan?`,
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Ya, Simpan', onPress: () => submitOrder() },
      ]
    );
  };

  const submitOrder = async () => {
    setLoading(true);
    try {
      // Generate order data
      const orderId = uuidv4();
      const fakturNo = `TEMP-${Date.now()}`;
      const orderDate = new Date();
      const totalAmount = calculateTotal();
      const orderType = isCallPlan ? 'route' : 'non-route';

      const orderData = {
        id: orderId,
        fakturNo,
        salesId: user!.id,
        outletId: outlet.id,
        orderDate: orderDate.toISOString(),
        totalAmount,
        paymentMethod,
        orderType,
        salesLatitude: gpsLocation.sales.latitude,
        salesLongitude: gpsLocation.sales.longitude,
        customerLatitude: gpsLocation.customer.latitude,
        customerLongitude: gpsLocation.customer.longitude,
        items: currentOrderItems.map(item => ({
          productId: item.productId,
          qtyKarton: item.qtyKarton,
          qtyBox: item.qtyBox,
          qtyPcs: item.qtyPcs,
          unitPrice: item.priceKarton, // Simplified - should use correct price based on unit
          subtotal: item.subtotal,
        })),
      };

      // Save to local DB
      await database.write(async () => {
        await collections.orders.create(o => {
          o.id = orderId;
          o.fakturNo = fakturNo;
          o.salesId = user!.id;
          o.outletId = outlet.id;
          o.orderDate = orderDate;
          o.totalAmount = totalAmount;
          o.paymentMethod = paymentMethod;
          o.orderType = orderType;
          o.salesLatitude = gpsLocation.sales.latitude;
          o.salesLongitude = gpsLocation.sales.longitude;
          o.customerLatitude = gpsLocation.customer.latitude;
          o.customerLongitude = gpsLocation.customer.longitude;
          o.synced = false;
        });

        for (const item of currentOrderItems) {
          await collections.orderItems.create(oi => {
            oi.orderId = orderId;
            oi.productId = item.productId;
            oi.qtyKarton = item.qtyKarton;
            oi.qtyBox = item.qtyBox;
            oi.qtyPcs = item.qtyPcs;
            oi.unitPrice = item.priceKarton;
            oi.subtotal = item.subtotal;
          });
        }

        // Create visit record
        await collections.visits.create(v => {
          v.id = uuidv4();
          v.salesId = user!.id;
          v.outletId = outlet.id;
          v.visitDate = orderDate;
          v.visitType = orderType === 'route' ? 'actual-route' : 'actual-non-route';
          v.hasOrder = true;
          v.orderId = orderId;
          v.latitude = gpsLocation.sales.latitude;
          v.longitude = gpsLocation.sales.longitude;
          v.synced = false;
        });
      });

      // Trigger sync
      syncService.syncAll();

      clearOrderItems();
      Alert.alert('Berhasil', 'Order tersimpan. Akan tersinkronisasi saat online.');
      navigation.goBack();
    } catch (error) {
      console.error('Submit order error:', error);
      Alert.alert('Error', 'Gagal menyimpan order');
    } finally {
      setLoading(false);
    }
  };

  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(searchText.toLowerCase())
  );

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
                { backgroundColor: isCallPlan ? '#000' : '#FF3B30' }
              ]}>
                <Text style={styles.typeBadgeText}>
                  {isCallPlan ? '● ROUTE' : '● NON-ROUTE'}
                </Text>
              </View>
            </View>
          </View>

          {/* GPS Status */}
          <View style={styles.gpsCard}>
            <View style={styles.gpsRow}>
              <Text style={styles.gpsLabel}>Lokasi Sales:</Text>
              {gpsLoading ? (
                <ActivityIndicator size="small" color="#007AFF" />
              ) : gpsLocation ? (
                <Text style={styles.gpsValue}>
                  {gpsLocation.sales.latitude.toFixed(6)}, {gpsLocation.sales.longitude.toFixed(6)}
                </Text>
              ) : (
                <Text style={[styles.gpsValue, { color: '#FF3B30' }]}>Belum tersedia</Text>
              )}
            </View>
            <View style={styles.gpsRow}>
              <Text style={styles.gpsLabel}>Lokasi Customer:</Text>
              <Text style={styles.gpsValue}>
                {outlet.latitude?.toFixed(6)}, {outlet.longitude?.toFixed(6)}
              </Text>
            </View>
            {gpsLocation && (
              <TouchableOpacity style={styles.refreshGpsButton} onPress={captureGPS}>
                <Text style={styles.refreshGpsText}>⟳ Ambil Ulang GPS</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Payment Method */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Metode Pembayaran</Text>
            <View style={styles.paymentButtons}>
              <TouchableOpacity
                style={[
                  styles.paymentButton,
                  paymentMethod === 'cash' && styles.paymentButtonActive
                ]}
                onPress={() => setPaymentMethod('cash')}
              >
                <Text style={[
                  styles.paymentButtonText,
                  paymentMethod === 'cash' && styles.paymentButtonTextActive
                ]}>TUNAI</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.paymentButton,
                  paymentMethod === 'kredit' && styles.paymentButtonActive
                ]}
                onPress={() => setPaymentMethod('kredit')}
              >
                <Text style={[
                  styles.paymentButtonText,
                  paymentMethod === 'kredit' && styles.paymentButtonTextActive
                ]}>KREDIT</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Products List */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Tambah Produk</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Cari produk..."
                value={searchText}
                onChangeText={setSearchText}
                placeholderTextColor="#999"
              />
            </View>

            <FlatList
              data={filteredProducts}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.productItem}
                  onPress={() => handleAddProduct(item)}
                >
                  <View style={styles.productInfo}>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.productPrice}>
                      Karton: Rp {item.priceKarton.toLocaleString('id-ID')} | 
                      Box: Rp {item.priceBox.toLocaleString('id-ID')} | 
                      Pcs: Rp {item.pricePcs.toLocaleString('id-ID')}
                    </Text>
                  </View>
                  <Text style={styles.addButton}>+ Tambah</Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <View style={styles.emptyProducts}>
                  <Text style={styles.emptyText}>
                    {searchText ? 'Produk tidak ditemukan' : 'Belum ada produk'}
                  </Text>
                </View>
              }
            />
          </View>

          {/* Order Summary */}
          {currentOrderItems.length > 0 && (
            <View style={styles.orderSummary}>
              <Text style={styles.summaryTitle}>Ringkasan Order ({currentOrderItems.length} item)</Text>
              
              <FlatList
                data={currentOrderItems}
                keyExtractor={item => item.productId.toString()}
                renderItem={({ item }) => (
                  <View style={styles.orderItem}>
                    <View style={styles.orderItemInfo}>
                      <Text style={styles.orderItemName}>{item.productName}</Text>
                      <Text style={styles.orderItemQty}>
                        {item.qtyKarton}K {item.qtyBox}B {item.qtyPcs}P
                      </Text>
                    </View>
                    <View style={styles.orderItemActions}>
                      <Text style={styles.orderItemSubtotal}>
                        Rp {item.subtotal.toLocaleString('id-ID')}
                      </Text>
                      <TouchableOpacity
                        style={styles.deleteButton}
                        onPress={() => removeOrderItem(item.productId)}
                      >
                        <Text style={styles.deleteButtonText}>Hapus</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              />

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>TOTAL</Text>
                <Text style={styles.totalValue}>
                  Rp {calculateTotal().toLocaleString('id-ID')}
                </Text>
              </View>

              <TouchableOpacity
                style={[
                  styles.submitButton,
                  loading && styles.submitButtonDisabled
                ]}
                onPress={handleSubmitOrder}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator size="large" color="#fff" />
                ) : (
                  <Text style={styles.submitButtonText}>SIMPAN ORDER</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>

      {/* Product Modal */}
      <Modal visible={showProductModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedProduct?.name}</Text>
              <TouchableOpacity onPress={() => setShowProductModal(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalQtyRow}>
              <QtyInput
                label="Karton"
                value={modalQty.karton}
                onChange={val => setModalQty({ ...modalQty, karton: val })}
                price={selectedProduct?.priceKarton}
              />
              <QtyInput
                label="Box"
                value={modalQty.box}
                onChange={val => setModalQty({ ...modalQty, box: val })}
                price={selectedProduct?.priceBox}
              />
              <QtyInput
                label="Pcs"
                value={modalQty.pcs}
                onChange={val => setModalQty({ ...modalQty, pcs: val })}
                price={selectedProduct?.pricePcs}
              />
            </View>

            <View style={styles.modalSubtotal}>
              <Text>Subtotal: Rp {selectedProduct ? calculateSubtotal(selectedProduct, modalQty).toLocaleString('id-ID') : '0'}</Text>
            </View>

            <TouchableOpacity
              style={styles.modalConfirmButton}
              onPress={confirmAddProduct}
            >
              <Text style={styles.modalConfirmText}>TAMBAHKAN</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const QtyInput: React.FC<{
  label: string;
  value: number;
  onChange: (val: number) => void;
  price: number;
}> = ({ label, value, onChange, price }) => (
  <View style={styles.qtyInputContainer}>
    <Text style={styles.qtyLabel}>{label} (Rp {price.toLocaleString('id-ID')})</Text>
    <View style={styles.qtyControls}>
      <TouchableOpacity
        style={styles.qtyButton}
        onPress={() => onChange(Math.max(0, value - 1))}
        disabled={value === 0}
      >
        <Text style={styles.qtyButtonText}>−</Text>
      </TouchableOpacity>
      <Text style={styles.qtyValue}>{value}</Text>
      <TouchableOpacity
        style={styles.qtyButton}
        onPress={() => onChange(value + 1)}
      >
        <Text style={styles.qtyButtonText}>+</Text>
      </TouchableOpacity>
    </View>
  </View>
);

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
    marginBottom: 8,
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
    marginTop: 12,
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
  },
  searchInput: {
    width: 200,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    padding: 8,
    fontSize: 14,
  },
  productItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  productInfo: {
    flex: 1,
  },
  productName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  productPrice: {
    fontSize: 11,
    color: '#999',
    marginTop: 2,
  },
  addButton: {
    color: '#007AFF',
    fontWeight: '600',
    fontSize: 13,
  },
  emptyProducts: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: '#999',
    fontSize: 14,
  },
  paymentButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  paymentButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#ddd',
    alignItems: 'center',
  },
  paymentButtonActive: {
    borderColor: '#007AFF',
    backgroundColor: '#e8f0fe',
  },
  paymentButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  paymentButtonTextActive: {
    color: '#007AFF',
  },
  orderSummary: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 12,
  },
  orderItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  orderItemInfo: {
    flex: 1,
  },
  orderItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  orderItemQty: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  orderItemActions: {
    alignItems: 'flex-end',
    gap: 8,
  },
  orderItemSubtotal: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
  },
  deleteButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#fee',
    borderRadius: 4,
  },
  deleteButtonText: {
    color: '#c00',
    fontSize: 11,
    fontWeight: '600',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 2,
    borderTopColor: '#007AFF',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#007AFF',
  },
  submitButton: {
    marginTop: 16,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 400,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  modalClose: {
    fontSize: 20,
    color: '#999',
  },
  modalQtyRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  qtyInputContainer: {
    flex: 1,
  },
  qtyLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 6,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  qtyButton: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  qtyValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
    minWidth: 30,
    textAlign: 'center',
  },
  modalSubtotal: {
    padding: 12,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    marginBottom: 16,
    alignItems: 'center',
  },
  modalConfirmButton: {
    padding: 16,
    backgroundColor: '#007AFF',
    borderRadius: 8,
    alignItems: 'center',
  },
  modalConfirmText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});