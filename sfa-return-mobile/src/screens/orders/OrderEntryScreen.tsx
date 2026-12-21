import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Alert, StyleSheet, TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore, useAuthStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { HeadlineMd, Title, Body, BodySm, Label, LabelSm, Mono, FONT } from '../../components/Typography';
import {
  PlusIcon, MinusIcon, GpsIcon, PackageIcon, ChevronRightIcon,
} from '../../components/Icons';
import { getCurrentLocation, gpsStatusLabel, type GpsFix } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { formatCurrency, generatePeriodOptions, isValidPeriod, parseMoney } from '../../utils/formatters';

interface CriteriaDef { id: number; label: string; targetUnit: string | null }
interface OutletsResponse { outlets: Array<{ id: number; name: string }> }
interface CallPlanRow { id: number; outletId: number | null; outletName: string | null; status: string }
interface CallPlansResponse { plans: CallPlanRow[] }
interface CatalogBrand {
  id: number;
  principalId: number;
  name: string;
  priceKarton: number | null;
  priceBox: number | null;
  pricePcs: number | null;
  isActive: number;
}
interface CatalogMasterData { brands: CatalogBrand[]; principals: Array<{ id: number; name: string }> }

interface OrderItem {
  productId: number;
  karton: number;
  box: number;
  pcs: number;
}

const lineTotal = (b: CatalogBrand, it: OrderItem): number =>
  it.karton * (b.priceKarton ?? 0) + it.box * (b.priceBox ?? 0) + it.pcs * (b.pricePcs ?? 0);

interface GolonganDraft {
  key: string;
  label: string;
  target: string;
  achievement: string;
}

export function OrderEntryScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const user = useAuthStore((s) => s.user);
  // Salesman and document kind are session facts, not user input.
  const salesman = user?.username ?? '';
  const docKind = 'sales' as const;
  const [period, setPeriod] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [wilayah, setWilayah] = useState('');
  // Order meta, stored in kwitansi JSON like the ESKA header extras.
  const [pono, setPono] = useState('');
  const [topDays, setTopDays] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [orderType, setOrderType] = useState('Reguler');
  const [splitInvoice, setSplitInvoice] = useState('');
  const [itemDiscounts, setItemDiscounts] = useState<Record<number, string>>({});
  const [bonusQty, setBonusQty] = useState<Record<number, number>>({});
  const [productSearch, setProductSearch] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [noOrderReason, setNoOrderReason] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const nextStep = () => {
    if (step === 1) {
      if (!salesman.trim()) return Alert.alert('Validasi', 'Salesman wajib diisi.');
      if (!period) return Alert.alert('Validasi', 'Periode wajib dipilih.');
      setStep(2);
    } else if (step === 2) {
      const hasItems = orderItems.some((it) => it.karton + it.box + it.pcs > 0)
        || Object.values(bonusQty).some((q) => q > 0);
      if (!hasItems && !noOrderReason) {
        return Alert.alert('Validasi', 'Pilih produk atau alasan tanpa order.');
      }
      setStep(3);
    }
  };
  const [golongan, setGolongan] = useState<GolonganDraft[]>([
    { key: 'g-1', label: '', target: '', achievement: '' },
  ]);
  const [criteriaAch, setCriteriaAch] = useState<Record<number, string>>({});
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const periodOptions = useMemo(() => generatePeriodOptions(12), []);

  const { data: criteriaData } = useQuery({
    queryKey: ['criteria-definitions'],
    queryFn: () => api.get<{ criteria: CriteriaDef[] }>('/criteria-definitions'),
    staleTime: 600_000,
  });
  const { data: outletsData } = useQuery({
    queryKey: ['outlets'],
    queryFn: () => api.get<OutletsResponse>('/outlets'),
    staleTime: 600_000,
  });
  const outlets = outletsData?.outlets ?? [];

  // The outlet is assigned by the supervisor through the daily call plan;
  // sales does not pick any store they like.
  const todayStr = (() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();
  const { data: plansData } = useQuery({
    queryKey: ['call-plans-today', salesman, todayStr],
    queryFn: () => api.get<CallPlansResponse>(`/call-plans?date=${todayStr}&salesman=${encodeURIComponent(salesman)}`),
    enabled: !!salesman,
  });
  const assignedOutlets = (plansData?.plans ?? [])
    .map((p) => outlets.find((o) => o.id === p.outletId))
    .filter((o): o is OutletsResponse['outlets'][number] => !!o);
  useEffect(() => {
    if (outletId == null && assignedOutlets.length > 0) setOutletId(assignedOutlets[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plansData, outletsData]);
  const [outletId, setOutletId] = useState<number | null>(null);

  // Multi-unit SKU order items
  const { data: catalogData } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<CatalogMasterData>('/master-data'),
    staleTime: 600_000,
  });
  const catalog = (catalogData?.brands ?? []).filter((b) => b.isActive === 1);
  const principals = catalogData?.principals ?? [];
  const [principalFilter, setPrincipalFilter] = useState<number | 'all'>('all');
  const filteredCatalog = catalog.filter((b) =>
    (principalFilter === 'all' || b.principalId === principalFilter)
    && b.name.toLowerCase().includes(productSearch.trim().toLowerCase()));
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);

  const brandById = (id: number) => catalog.find((b) => b.id === id);
  const orderTotal = orderItems.reduce(
    (sum, it) => sum + lineTotal(brandById(it.productId)!, it), 0,
  );
  // Document discount + PPN preview; the backend recomputes the same totals.
  const [discount, setDiscount] = useState('');
  const [taxRate, setTaxRate] = useState(0);
  const discountValue = Math.min(Number(discount.replace(/[^0-9]/g, '')) || 0, Math.round(orderTotal));
  const taxable = Math.max(0, Math.round(orderTotal) - discountValue);
  const taxValue = Math.round((taxable * taxRate) / 100);
  const grandTotal = taxable + taxValue;

  const setQty = (productId: number, unit: 'karton' | 'box' | 'pcs', delta: number) => {
    setOrderItems((items) => items.map((it) =>
      it.productId === productId
        ? { ...it, [unit]: Math.max(0, it[unit] + delta) }
        : it,
    ));
  };
  const toggleProduct = (productId: number) => {
    setOrderItems((items) =>
      items.some((it) => it.productId === productId)
        ? items.filter((it) => it.productId !== productId)
        : [...items, { productId, karton: 0, box: 0, pcs: 0 }],
    );
  };
  const orderSummary = orderItems
    .filter((it) => it.karton + it.box + it.pcs > 0)
    .map((it) => {
      const parts: string[] = [];
      if (it.karton) parts.push(`${it.karton} Ktn`);
      if (it.box) parts.push(`${it.box} Box`);
      if (it.pcs) parts.push(`${it.pcs} PCS`);
      return `${parts.join(', ')} ${brandById(it.productId)?.name ?? ''}`;
    })
    .join('; ');
  // One line per product x unit, the ESKA FOrderD1 shape. Item discounts are
  // spread over the product's unit lines proportionally to each line's value.
  const discountOf = (productId: number): number =>
    Math.max(0, Number((itemDiscounts[productId] ?? '').replace(/[^0-9]/g, '')) || 0);

  const orderLines = orderItems.flatMap((it) => {
    const b = brandById(it.productId);
    if (!b) return [];
    const raw: Array<{ uom: string; qty: number; price: number }> = [];
    if (it.karton > 0) raw.push({ uom: 'Karton', qty: it.karton, price: b.priceKarton ?? 0 });
    if (it.box > 0) raw.push({ uom: 'Box', qty: it.box, price: b.priceBox ?? 0 });
    if (it.pcs > 0) raw.push({ uom: 'PCS', qty: it.pcs, price: b.pricePcs ?? 0 });
    const rawTotal = raw.reduce((s, l) => s + l.qty * l.price, 0);
    const disc = Math.min(discountOf(it.productId), rawTotal);
    return raw.map((l) => {
      const gross = l.qty * l.price;
      const lineDisc = rawTotal > 0 ? Math.round(disc * (gross / rawTotal)) : 0;
      return {
        productId: b.id, productName: b.name, uom: l.uom,
        qty: l.qty, unitPrice: l.price, discount: lineDisc, amount: gross - lineDisc,
      };
    }).concat((bonusQty[it.productId] ?? 0) > 0 ? [{
      productId: b.id, productName: b.name, uom: 'Bonus',
      qty: bonusQty[it.productId], unitPrice: 0, discount: 0, amount: 0,
    }] : []);
  });
  const criteria = criteriaData?.criteria ?? [];

  // GPS auto-capture on open
  useEffect(() => {
    let cancelled = false;
    getCurrentLocation().then((fix) => {
      if (!cancelled) setGpsFix(fix);
    });
    return () => { cancelled = true; };
  }, []);

  const takePhoto = async () => {
    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
    if (!permissionResult.granted) {
      Alert.alert('Kamera', 'Izin kamera ditolak.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!result.canceled && result.assets?.[0]?.uri) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const setGolonganRow = (key: string, patch: Partial<GolonganDraft>) => {
    setGolongan((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const addGolonganRow = () => {
    setGolongan((rows) => [...rows, {
      key: `g-${Date.now()}`, label: '', target: '', achievement: '',
    }]);
  };
  const removeGolonganRow = (key: string) => {
    setGolongan((rows) => (rows.length > 1 ? rows.filter((r) => r.key !== key) : rows));
  };

  const save = async () => {
    // Validation
    if (!salesman.trim()) return Alert.alert('Validasi', 'Salesman wajib diisi.');
    if (!period || !isValidPeriod(period)) {
      return Alert.alert('Validasi', 'Periode wajib berformat YYYY-MM, contoh: 2026-12.');
    }

    // Upload the visit photo first; the order still saves if it fails.
    let uploadedPhotoUrl: string | null = null;
    if (isOnline && photoUri) {
      try {
        const form = new FormData();
        form.append('file', { uri: photoUri, name: 'visit.jpg', type: 'image/jpeg' } as any);
        const up = await api.postForm<{ url: string }>('/uploads', form);
        uploadedPhotoUrl = up.url;
      } catch { /* best-effort */ }
    }

    const payload: Record<string, unknown> = {
      salesman: salesman.trim(),
      // Multi-unit SKU order: computed from catalog prices
      product: orderSummary || null,
      period,
      // shortcut: one default document format; add a picker when multiple
      // formats are active (backend requires formatId).
      formatId: 1,
      wilayah: wilayah.trim() || null,
      insentifTotal: orderItems.some((it) => it.karton + it.box + it.pcs > 0) ? orderTotal : 0,
      // Server recomputes subtotal, discount, PPN and grand total from the
      // lines; these are the inputs it uses.
      discountTotal: discountValue,
      taxRate,
      docKind,
      outletId,
      // Photo is a local reference — kept on-device until an upload endpoint exists.
      photoUri: photoUri ?? null,
      photoUrl: uploadedPhotoUrl,
      gps: gpsFix ? { latitude: gpsFix.latitude, longitude: gpsFix.longitude, accuracy: gpsFix.accuracy } : null,
      golonganRows: golongan
        .filter((g) => g.label.trim())
        .map((g) => ({
          label: g.label.trim(),
          target: parseMoney(g.target) ?? 0,
          achievement: parseMoney(g.achievement) ?? 0,
        })),
      criteriaRows: criteria
        .filter((c) => criteriaAch[c.id]?.trim())
        .map((c) => ({
          criteriaId: c.id,
          label: c.label,
          targetUnit: c.targetUnit ?? null,
          achievementValue: parseMoney(criteriaAch[c.id] ?? '') ?? 0,
        })),
      orderLines,
      kwitansi: {
        ...(pono.trim() ? { pono: pono.trim() } : {}),
        ...(topDays.trim() ? { topDays: topDays.trim() } : {}),
        ...(deliveryDate.trim() ? { deliveryDate: deliveryDate.trim() } : {}),
        orderType,
        ...(splitInvoice.trim() ? { splitInvoice: Number(splitInvoice.replace(/[^0-9]/g, '')) } : {}),
        ...(recipientName.trim() ? { recipientName: recipientName.trim() } : {}),
        ...(noOrderReason ? { noOrderReason } : {}),
      },
    };

    setSaving(true);
    try {
      if (isOnline) {
        await api.post('/documents', payload);
        queryClient.invalidateQueries({ queryKey: ['documents'] });
        Alert.alert('Tersimpan', 'Dokumen berhasil dibuat di server.', [
          { text: 'OK', onPress: () => navigation.goBack() },
        ]);
      } else {
        // Offline: enqueue for the batch sync engine.
        await enqueue({
          entity: 'document',
          operation: 'create',
          payload,
          label: `Dokumen baru • ${salesman.trim()} • ${period}`,
        });
        incrementPendingSync();
        Alert.alert(
          'Tersimpan Offline',
          'Dokumen masuk antrian sync dan akan dikirim saat online.',
          [{ text: 'OK', onPress: () => navigation.goBack() }],
        );
      }
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Dokumen tidak dapat disimpan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
    <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <HeadlineMd>Order Entry</HeadlineMd>
        <BodySm>
          {assignedOutlets.find((o) => o.id === outletId)?.name ?? 'Pilih outlet dari rencana supervisor'}
        </BodySm>
        <Mono style={{ color: isOnline ? '#006E2D' : '#92400E' }}>
          {isOnline ? 'Online' : 'Offline'} • tersimpan otomatis
        </Mono>
      </View>

      {/* Step tabs, same sequence as the ESKA order flow */}
      <View style={styles.stepTabs}>
        {([
          [1, 'Outlet & Info'],
          [2, 'Produk & Harga'],
          [3, 'Foto & Review'],
        ] as const).map(([n, label]) => (
          <TouchableOpacity
            key={n}
            onPress={() => setStep(n)}
            accessibilityRole="tab"
            accessibilityState={{ selected: step === n }}
            style={[styles.stepTab, step === n && styles.stepTabActive]}
          >
            <LabelSm style={{ color: step === n ? '#FFFFFF' : '#475569' }}>{n}. {label}</LabelSm>
          </TouchableOpacity>
        ))}
      </View>

      {/* Main fields */}
      <Card variant="outlined" style={styles.card}>
        {step === 1 && (<>
        <Label style={styles.fieldLabel}>Salesman</Label>
        <Mono style={{ color: '#111827' }}>{salesman}</Mono>

        <Label style={styles.fieldLabel}>Periode * (YYYY-MM)</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.periodScroll}>
          {periodOptions.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => setPeriod(p)}
              style={[styles.periodChip, period === p && styles.periodChipActive]}
            >
              <LabelSm style={{ color: period === p ? '#FFFFFF' : '#475569' }}>{p}</LabelSm>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Label style={styles.fieldLabel}>Wilayah</Label>
        <TextInput style={styles.input} value={wilayah} onChangeText={setWilayah} placeholder="Wilayah / territory" placeholderTextColor="#94A3B8" />

        </>)}
        {step === 3 && (<>
        <Label style={styles.fieldLabel}>PONO / No. Pesanan</Label>
        <TextInput style={styles.input} value={pono} onChangeText={setPono} placeholder="Nomor pesanan (opsional)" placeholderTextColor="#94A3B8" />

        <View style={styles.metaRow}>
          <View style={styles.metaCol}>
            <Label style={styles.fieldLabel}>TOP (hari)</Label>
            <TextInput style={styles.input} value={topDays} onChangeText={setTopDays} placeholder="30" placeholderTextColor="#94A3B8" keyboardType="numeric" />
          </View>
          <View style={styles.metaCol}>
            <Label style={styles.fieldLabel}>Tanggal Kirim</Label>
            <TextInput style={styles.input} value={deliveryDate} onChangeText={setDeliveryDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94A3B8" />
          </View>
        </View>

        <Label style={styles.fieldLabel}>Tipe Order</Label>
        <View style={styles.kindRow}>
          {['Reguler', 'Back Order', 'Topping Up'].map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setOrderType(t)}
              style={[styles.kindChip, orderType === t && styles.kindChipActive]}
            >
              <LabelSm style={{ color: orderType === t ? '#FFFFFF' : '#475569' }}>{t}</LabelSm>
            </TouchableOpacity>
          ))}
        </View>

        <Label style={styles.fieldLabel}>Split Invoice (Rp, opsional)</Label>
        <TextInput style={styles.input} value={splitInvoice} onChangeText={setSplitInvoice} placeholder="0" placeholderTextColor="#94A3B8" keyboardType="numeric" />
        </>)}

        {/* Outlet comes from the supervisor's call plan, not free choice. */}
        {step === 1 && (
          <>
            <Label style={styles.fieldLabel}>Outlet (dari rencana supervisor):</Label>
            {assignedOutlets.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.outletScroll}>
                {assignedOutlets.map((o) => (
                  <TouchableOpacity
                    key={o.id}
                    onPress={() => setOutletId(o.id)}
                    style={[styles.outletChip, outletId === o.id && styles.outletChipActive]}
                  >
                    <LabelSm style={{ color: outletId === o.id ? '#FFFFFF' : '#475569' }}>{o.name}</LabelSm>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <BodySm style={styles.productHint}>Belum ada outlet di-assign. Hubungi supervisor.</BodySm>
            )}
          </>
        )}
      </Card>

      {/* Multi-unit SKU order items */}
      {catalog.length > 0 && (
        <>
          <Title style={styles.sectionTitle}>Item Order (Multi-Unit)</Title>
          <Card variant="outlined" style={styles.card} padding="sm">
            {step === 2 && (<>
            <TextInput
              style={styles.input}
              value={productSearch}
              onChangeText={setProductSearch}
              placeholder="Cari produk..."
              placeholderTextColor="#94A3B8"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.productScroll}>
              {([{ id: 'all' as const, name: 'Semua' }, ...principals]).map((p) => (
                <TouchableOpacity
                  key={String(p.id)}
                  onPress={() => setPrincipalFilter(p.id)}
                  style={[styles.productChip, principalFilter === p.id && styles.productChipActive]}
                >
                  <LabelSm style={{ color: principalFilter === p.id ? '#FFFFFF' : '#475569' }}>{p.name}</LabelSm>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.productScroll}>
              {filteredCatalog.map((b) => (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => toggleProduct(b.id)}
                  style={[styles.productChip, orderItems.some((it) => it.productId === b.id) && styles.productChipActive]}
                >
                  <LabelSm style={{ color: orderItems.some((it) => it.productId === b.id) ? '#FFFFFF' : '#475569' }}>
                    {b.name}
                  </LabelSm>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {orderItems.map((it) => {
              const b = brandById(it.productId)!;
              return (
                <View key={it.productId} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <PackageIcon size={16} color="#1E40AF" />
                    <Label>{b.name}</Label>
                    <Mono style={styles.itemLineTotal}>{formatCurrency(lineTotal(b, it))}</Mono>
                  </View>
                  {([
                    ['karton', 'Karton', b.priceKarton],
                    ['box', 'Box', b.priceBox],
                    ['pcs', 'PCS', b.pricePcs],
                  ] as const).map(([unit, label, price]) => (
                    <View key={unit} style={styles.stepperRow}>
                      <Mono style={styles.stepperLabel}>
                        {label} • {formatCurrency(price)}
                      </Mono>
                      <View style={styles.stepper}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          onPress={() => setQty(it.productId, unit, -1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Kurangi ${label} ${b.name}`}
                        >
                          <MinusIcon size={14} color="#111827" />
                        </TouchableOpacity>
                        <Mono style={styles.stepperQty}>{it[unit]}</Mono>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          onPress={() => setQty(it.productId, unit, 1)}
                          accessibilityRole="button"
                          accessibilityLabel={`Tambah ${label} ${b.name}`}
                        >
                          <PlusIcon size={14} color="#111827" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                  <View style={styles.itemDiscRow}>
                    <Label style={{ color: '#475569' }}>Diskon item (Rp)</Label>
                    <TextInput
                      style={[styles.input, styles.itemDiscInput]}
                      value={itemDiscounts[it.productId] ?? ''}
                      onChangeText={(v) => setItemDiscounts((prev) => ({ ...prev, [it.productId]: v }))}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                  <View style={styles.stepperRow}>
                    <Mono style={styles.stepperLabel}>Bonus • PCS</Mono>
                    <View style={styles.stepper}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => setBonusQty((prev) => ({ ...prev, [it.productId]: Math.max(0, (prev[it.productId] ?? 0) - 1) }))}
                        accessibilityRole="button"
                        accessibilityLabel={`Kurangi Bonus ${b.name}`}
                      >
                        <MinusIcon size={14} color="#111827" />
                      </TouchableOpacity>
                      <Mono style={styles.stepperQty}>{bonusQty[it.productId] ?? 0}</Mono>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => setBonusQty((prev) => ({ ...prev, [it.productId]: (prev[it.productId] ?? 0) + 1 }))}
                        accessibilityRole="button"
                        accessibilityLabel={`Tambah Bonus ${b.name}`}
                      >
                        <PlusIcon size={14} color="#111827" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}

            {orderItems.length === 0 && (
              <View style={styles.noOrderBox}>
                <BodySm style={styles.productHint}>Tidak ada order? Pilih alasan:</BodySm>
                <View style={styles.kindRow}>
                  {['Stok masih banyak', 'Harga mahal', 'Outlet tutup', 'Pemilik tidak ada', 'Lainnya'].map((reason) => (
                    <TouchableOpacity
                      key={reason}
                      onPress={() => setNoOrderReason((prev) => (prev === reason ? null : reason))}
                      style={[styles.kindChip, noOrderReason === reason && styles.kindChipActive]}
                    >
                      <LabelSm style={{ color: noOrderReason === reason ? '#FFFFFF' : '#475569' }}>{reason}</LabelSm>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            </>)}
            {step === 3 && (<>
            {orderItems.length > 0 && (
              <>
                <View style={styles.orderTotalRow}>
                  <Label style={{ color: '#475569' }}>Subtotal</Label>
                  <Title style={{ color: '#111827' }}>{formatCurrency(orderTotal)}</Title>
                </View>
                <View style={styles.orderTotalRow}>
                  <Label style={{ color: '#475569' }}>Diskon (Rp)</Label>
                  <TextInput
                    style={[styles.input, styles.discInput]}
                    value={discount}
                    onChangeText={setDiscount}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                <View style={styles.ppnRow}>
                  <Label style={{ color: '#475569' }}>PPN</Label>
                  {[0, 11].map((rate) => (
                    <TouchableOpacity
                      key={rate}
                      onPress={() => setTaxRate(rate)}
                      style={[styles.ppnChip, taxRate === rate && styles.ppnChipActive]}
                    >
                      <LabelSm style={{ color: taxRate === rate ? '#FFFFFF' : '#475569' }}>{rate}%</LabelSm>
                    </TouchableOpacity>
                  ))}
                  <Mono style={{ marginLeft: 'auto', color: '#475569' }}>{formatCurrency(taxValue)}</Mono>
                </View>
                <View style={styles.orderTotalRow}>
                  <Label style={{ color: '#475569' }}>Grand Total</Label>
                  <Title style={{ color: '#16A34A' }}>{formatCurrency(grandTotal)}</Title>
                </View>
              </>
            )}
            </>)}
          </Card>
        </>
      )}

      {step === 3 && (<>
      {/* Golongan rows */}
      <Title style={styles.sectionTitle}>Golongan Produk</Title>
      {golongan.map((g) => (
        <Card key={g.key} variant="outlined" style={styles.card} padding="sm">
          <TextInput
            style={styles.input}
            value={g.label}
            onChangeText={(v) => setGolonganRow(g.key, { label: v })}
            placeholder="Label golongan (mis. Gol A)"
            placeholderTextColor="#94A3B8"
          />
          <View style={styles.golRowInputs}>
            <TextInput
              style={[styles.input, styles.golInput]}
              value={g.target}
              onChangeText={(v) => setGolonganRow(g.key, { target: v })}
              placeholder="Target"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.input, styles.golInput]}
              value={g.achievement}
              onChangeText={(v) => setGolonganRow(g.key, { achievement: v })}
              placeholder="Achievement"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
            />
            <TouchableOpacity
              onPress={() => removeGolonganRow(g.key)}
              style={styles.minusBtn}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              disabled={golongan.length === 1}
            >
              <MinusIcon size={16} color="#DC2626" />
            </TouchableOpacity>
          </View>
        </Card>
      ))}
      <TouchableOpacity onPress={addGolonganRow} style={styles.addRowBtn}>
        <PlusIcon size={18} color="#111827" />
        <Label>Tambah Golongan</Label>
      </TouchableOpacity>

      {/* Criteria */}
      {criteria.length > 0 && (
        <>
          <Title style={styles.sectionTitle}>Kriteria</Title>
          <Card variant="outlined" style={styles.card} padding="sm">
            {criteria.map((c) => (
              <View key={c.id} style={styles.criteriaRow}>
                <View style={styles.criteriaLabel}>
                  <BodySm numberOfLines={1}>{c.label}</BodySm>
                  {c.targetUnit && <Mono>{c.targetUnit}</Mono>}
                </View>
                <TextInput
                  style={[styles.input, styles.criteriaInput]}
                  value={criteriaAch[c.id] ?? ''}
                  onChangeText={(v) => setCriteriaAch((prev) => ({ ...prev, [c.id]: v }))}
                  placeholder="Achievement"
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                />
              </View>
            ))}
          </Card>
        </>
      )}

      {/* Photo */}
      <Title style={styles.sectionTitle}>Bukti Foto (opsional)</Title>
      <Card variant="outlined" style={styles.card} padding="sm">
        {photoUri ? (
          <View style={styles.photoRow}>
            <StatusBadge status="success" label="1 foto tersimpan di perangkat" />
            <TouchableOpacity onPress={() => setPhotoUri(null)}>
              <LabelSm style={{ color: '#DC2626' }}>Hapus</LabelSm>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity onPress={takePhoto} style={styles.photoBtn}>
            <PackageIcon size={18} color="#1E40AF" />
            <Body>Ambil foto dari kamera</Body>
          </TouchableOpacity>
        )}
        <BodySm style={styles.photoNote}>
          Foto diunggah ke server saat order disimpan (mode online).
        </BodySm>
      </Card>

      <Card variant="outlined" style={styles.card}>
        <Label style={styles.fieldLabel}>Nama Penerima / Penanda Tangan</Label>
        <TextInput
          style={styles.input}
          value={recipientName}
          onChangeText={setRecipientName}
          placeholder="Nama penerima order"
          placeholderTextColor="#94A3B8"
        />
      </Card>
      </>)}
    </ScrollView>

    {/* Sticky checkout bar: totals and save stay visible, like ESKA's
        persistent order footer. */}
    <View style={styles.stickyBar}>
      <View style={styles.stickyTotals}>
        <Mono numberOfLines={1} style={{ color: '#475569' }}>
          Subtotal {formatCurrency(orderTotal)} • Diskon -{formatCurrency(discountValue)} • PPN {taxRate}% {formatCurrency(taxValue)}
        </Mono>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Label style={{ color: '#475569' }}>Langkah {step}/3 • Grand Total</Label>
          <Title style={{ color: '#16A34A' }}>{formatCurrency(grandTotal)}</Title>
        </View>
      </View>
      {step > 1 && (
        <Button variant="outlined" onPress={() => setStep((s) => (s - 1) as 1 | 2 | 3)}>
          Kembali
        </Button>
      )}
      {step < 3 ? (
        <Button
          variant="with-icon"
          onPress={nextStep}
          icon={<ChevronRightIcon size={18} color="#FFFFFF" />}
        >
          Lanjut
        </Button>
      ) : (
        <Button
          variant="with-icon"
          loading={saving}
          onPress={save}
          icon={<ChevronRightIcon size={18} color="#FFFFFF" />}
        >
          Simpan
        </Button>
      )}
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  stickyBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
  },
  stickyTotals: { flex: 1, minWidth: 0, gap: 1 },
  noOrderBox: { gap: 6, marginTop: 8 },
  stepTabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, marginTop: 8 },
  stepTab: {
    flex: 1, alignItems: 'center', paddingVertical: 8,
    borderRadius: 9999, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0',
  },
  stepTabActive: { backgroundColor: '#111827', borderColor: '#111827' },
  header: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 4 },
  card: { marginHorizontal: 24, marginTop: 12, gap: 10 },
  gpsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gpsRefresh: { marginLeft: 'auto' },
  gpsCoords: { color: '#16A34A' },
  fieldLabel: { color: '#475569', fontSize: 12 },
  input: {
    fontFamily: FONT.regular,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 14, color: '#111827',
  },
  periodScroll: { flexDirection: 'row' },
  periodChip: {
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  periodChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  kindRow: { flexDirection: 'row', gap: 8 },
  kindChip: {
    borderRadius: 9999, paddingHorizontal: 16, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  kindChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  outletScroll: { marginTop: 4 },
  outletChip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  outletChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  productScroll: { marginTop: 4, marginBottom: 8 },
  productChip: {
    borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    marginRight: 8,
  },
  productChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  itemCard: {
    backgroundColor: '#F1F5F9', borderRadius: 12, padding: 12, gap: 8,
    marginTop: 4,
  },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemLineTotal: { marginLeft: 'auto', color: '#16A34A' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepperLabel: { color: '#475569', flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  stepperQty: { minWidth: 24, textAlign: 'center', color: '#111827', fontWeight: '600', fontSize: 14 },
  orderTotalRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0', marginTop: 8,
  },
  discInput: { flex: 1, marginLeft: 12, textAlign: 'right' },
  metaRow: { flexDirection: 'row', gap: 8 },
  metaCol: { flex: 1 },
  itemDiscRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  itemDiscInput: { flex: 1, textAlign: 'right' },
  ppnRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  ppnChip: {
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 5,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  ppnChipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  productHint: { marginTop: 8, color: '#475569' },
  sectionTitle: { marginHorizontal: 24, marginTop: 24, marginBottom: 4 },
  golRowInputs: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  golInput: { flex: 1 },
  minusBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#FEF2F2', justifyContent: 'center', alignItems: 'center',
  },
  addRowBtn: {
    marginHorizontal: 24, marginTop: 12,
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8,
  },
  criteriaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  criteriaLabel: { flex: 1, gap: 2 },
  criteriaInput: { width: 130 },
  photoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  photoBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  photoNote: { marginTop: 4 },
  saveBtn: { marginHorizontal: 24, marginTop: 20, marginBottom: 32 },
});

export default OrderEntryScreen;
