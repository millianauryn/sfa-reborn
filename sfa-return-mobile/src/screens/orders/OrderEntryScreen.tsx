import React, { useEffect, useMemo, useState } from 'react';
import {
  View, TextInput, ScrollView, Alert, StyleSheet, TouchableOpacity, Image, ActivityIndicator,
  Modal, FlatList,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../utils/api';
import { useOffline } from '../../hooks/useOffline';
import { useOfflineStore, useAuthStore } from '../../stores';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { SearchableSelect } from '../../components/SearchableSelect';
import { HeadlineMd, Title, BodySm, LabelSm, Mono, FONT } from '../../components/Typography';
import {
  PlusIcon, MinusIcon, PackageIcon, ChevronRightIcon, ChevronDownIcon, ChevronUpIcon,
  BackIcon, SearchIcon, CheckIcon,
} from '../../components/Icons';
import { getCurrentLocation, gpsStatusLabel, type GpsFix } from '../../services/location';
import { enqueue } from '../../services/offlineQueue';
import { isDayClosed, DAY_CLOSED_MESSAGE, useGeofenceStore } from '../../services/geofence';
import { formatCurrency, isValidPeriod, parseMoney } from '../../utils/formatters';
import { compressPhotoUri } from '../../utils/compressPhoto';

interface OutletsResponse { outlets: Array<{ id: number; name: string; openHour?: string | null; closeHour?: string | null }> }
interface CallPlanRow { id: number; outletId: number | null; outletName: string | null; status: string; isPjp: number }
interface CallPlansResponse { plans: CallPlanRow[] }
interface CatalogBrand {
  id: number;
  principalId: number;
  name: string;
  barcode?: string | null;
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

const STEPS: Array<{ n: 1 | 2 | 3; label: string }> = [
  { n: 1, label: 'Outlet & Info' },
  { n: 2, label: 'Produk & Harga' },
  { n: 3, label: 'Foto & Review' },
];

const NO_ORDER_REASONS = [
  'Stok masih banyak', 'Harga mahal', 'Outlet tutup', 'Pemilik tidak ada', 'Lainnya',
];

export function OrderEntryScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOffline();
  const incrementPendingSync = useOfflineStore((s) => s.incrementPendingSync);

  const user = useAuthStore((s) => s.user);
  // Salesman and document kind are session facts, not user input.
  const salesman = user?.username ?? '';
  const docKind = 'sales' as const;
  // Period is always the current month (monthly order grouping); it is not
  // shown or editable in the order form.
  const [period] = useState(() => {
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
  const [recipientName, setRecipientName] = useState('');
  const [noOrderReason, setNoOrderReason] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [picker, setPicker] = useState<null | 'outlet' | 'principal' | 'product'>(null);
  const goStarted = useGeofenceStore((s) => s.goStarted);
  const currentOutlet = useGeofenceStore((s) => s.currentOutlet);
  const perOutletToday = useGeofenceStore((s) => s.perOutletToday);
  const [breakdownOpen, setBreakdownOpen] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);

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
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const hoursBypassRef = React.useRef(false);

  const { data: outletsData } = useQuery({
    queryKey: ['outlets', salesman],
    queryFn: () => api.get<OutletsResponse>(`/outlets?fields=points${salesman ? `&salesman=${encodeURIComponent(salesman)}` : ''}`),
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
  const assignedOutlets = useMemo(() => (plansData?.plans ?? [])
    .map((p) => outlets.find((o) => o.id === p.outletId))
    .filter((o): o is OutletsResponse['outlets'][number] => !!o), [plansData, outlets]);
  useEffect(() => {
    if (outletId == null && assignedOutlets.length > 0) setOutletId(assignedOutlets[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plansData, outletsData]);
  const route = useRoute<any>();
  const paramOutletId = route.params?.outletId != null ? Number(route.params.outletId) : null;
  const [outletId, setOutletId] = useState<number | null>(paramOutletId);
  useEffect(() => {
    if (paramOutletId != null) setOutletId(paramOutletId);
  }, [paramOutletId]);

  // ESKA pattern: an order outside today's PJP plan (e.g. out-of-town outlet)
  // is still allowed, but flagged non-PJP for supervisor review.
  // Only outlets on today's route can be ordered; before plans load, fall
  // back to the full list so the picker never dead-ends during loading.
  const selectableOutlets = useMemo(
    () => (plansData ? assignedOutlets : outlets),
    [plansData, assignedOutlets, outlets],
  );
  const selectedPlan = (plansData?.plans ?? []).find((p) => p.outletId === outletId);
  const visitStartedHere = (selectedPlan?.status === 'visited')
    || currentOutlet?.id === outletId
    || (outletId != null && perOutletToday[outletId] != null);
  const isNonPjpOrder = !(selectedPlan?.status === 'visited' && selectedPlan.isPjp === 1);

  // Multi-unit SKU order items
  const { data: catalogData } = useQuery({
    queryKey: ['master-data'],
    queryFn: () => api.get<CatalogMasterData>('/master-data'),
    staleTime: 600_000,
  });
  const catalog = useMemo(
    () => (catalogData?.brands ?? []).filter((b) => b.isActive === 1),
    [catalogData],
  );
  const principals = catalogData?.principals ?? [];
  const [principalFilter, setPrincipalFilter] = useState<number | 'all'>('all');
  const catalogByPrincipal = useMemo(
    () => catalog.filter((b) => principalFilter === 'all' || b.principalId === principalFilter),
    [catalog, principalFilter],
  );
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);

  // O(1) product lookup: the previous `.find` per line made every keystroke
  // scan the full 15k catalog.
  const brandById = useMemo(() => {
    const m = new Map(catalog.map((b) => [b.id, b] as const));
    return (id: number) => m.get(id);
  }, [catalog]);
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

  // Repeat the outlet's last order as the starting cart (suggested order).
  const repeatLastOrder = async () => {
    if (outletId == null) return Alert.alert('Validasi', 'Pilih outlet dulu.');
    try {
      const list = await api.get<{ documents: Array<{ id: number }> }>(
        `/documents?outlet_id=${outletId}${salesman ? `&salesman=${encodeURIComponent(salesman)}` : ''}&limit=20`,
      );
      const docs = list.documents ?? [];
      for (const d of docs) {
        const detail = await api.get<{ document: { orderLines?: any[] } }>(`/documents/${d.id}`);
        const lines = (detail.document.orderLines ?? []).filter((l: any) => l.productId != null && l.uom !== 'Bonus');
        if (lines.length === 0) continue;
        const grouped = new Map<number, OrderItem>();
        const bonuses: Record<number, number> = {};
        for (const l of detail.document.orderLines ?? []) {
          if (l.uom === 'Bonus' && l.productId != null) bonuses[l.productId] = (bonuses[l.productId] ?? 0) + Number(l.qty ?? 0);
        }
        for (const l of lines) {
          const cur = grouped.get(l.productId) ?? { productId: l.productId, karton: 0, box: 0, pcs: 0 };
          if (l.uom === 'Karton') cur.karton += Number(l.qty ?? 0);
          else if (l.uom === 'Box') cur.box += Number(l.qty ?? 0);
          else cur.pcs += Number(l.qty ?? 0);
          grouped.set(l.productId, cur);
        }
        setOrderItems(Array.from(grouped.values()));
        setBonusQty(bonuses);
        Alert.alert('Pesan Ulang', `${grouped.size} produk dari DOC-${d.id} dimuat. Sesuaikan qty sebelum simpan.`);
        return;
      }
      Alert.alert('Pesan Ulang', 'Belum ada order sebelumnya untuk outlet ini.');
    } catch (e: any) {
      Alert.alert('Gagal', e?.message ?? 'Order terakhir tidak dapat dimuat');
    }
  };

  // Barcode scan (lazy: expo-camera native module arrives with the next APK build).
  const [scanning, setScanning] = useState(false);
  const [CameraViewComp, setCameraViewComp] = useState<any>(null);
  const lastScanRef = React.useRef(0);
  const openScanner = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('expo-camera');
      const perm = mod.requestCameraPermissionsAsync
        ? await mod.requestCameraPermissionsAsync()
        : await mod.Camera.getCameraPermissionsAsync();
      if (!perm?.granted) return Alert.alert('Kamera', 'Izin kamera ditolak.');
      setCameraViewComp(() => mod.CameraView);
      setScanning(true);
    } catch {
      Alert.alert('Scan Barcode', 'Scanner butuh build APK terbaru. Instal APK terbaru lalu coba lagi.');
    }
  };
  const handleBarcode = ({ data }: { data: string }) => {
    const now = Date.now();
    if (now - lastScanRef.current < 1500) return;
    lastScanRef.current = now;
    const code = String(data).trim();
    const brand = catalog.find(
      (b) => b.barcode != null && String(b.barcode) === code,
    ) ?? catalog.find((b) => String(b.id) === code)
      ?? catalog.find((b) => b.name.toLowerCase() === code.toLowerCase());
    if (!brand) {
      Alert.alert('Tidak Dikenal', `Kode ${code} tidak ada di katalog.`);
      return;
    }
    setOrderItems((items) =>
      items.some((it) => it.productId === brand.id)
        ? items
        : [...items, { productId: brand.id, karton: 0, box: 0, pcs: 0 }],
    );
    setScanning(false);
    Alert.alert('Produk Ditambahkan', brand.name);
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
    const result = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (!result.canceled && result.assets?.[0]?.uri) {
      setPhotoUri(await compressPhotoUri(result.assets[0].uri));
    }
  };

  // Shared gates for opening the confirmation summary and for the actual save.
  const validateForSave = (): boolean => {
    if (isDayClosed()) { Alert.alert('Hari Selesai', DAY_CLOSED_MESSAGE); return false; }
    // The day is sequential: no order before Go, and the visit at this outlet
    // must have started (plan visited, or GPS inside the outlet radius today).
    if (!goStarted) { Alert.alert('Validasi', 'Tekan Absen Go dulu di tab Activity.'); return false; }
    if (outletId != null && plansData && !assignedOutlets.some((o) => o.id === outletId)) {
      Alert.alert('Bukan Rute', 'Outlet ini bukan rute Anda hari ini dan tidak bisa diorder.');
      return false;
    }
    if (!visitStartedHere) {
      Alert.alert('Validasi', 'Mulai kunjungan outlet dulu: masuk radius outlet atau tandai dikunjungi di Call Plan.');
      return false;
    }
    if (!salesman.trim()) { Alert.alert('Validasi', 'Salesman wajib diisi.'); return false; }
    if (!period || !isValidPeriod(period)) {
      Alert.alert('Validasi', 'Periode wajib berformat YYYY-MM, contoh: 2026-12.');
      return false;
    }
    // A no-order outcome needs photo evidence before it can be saved.
    if (orderItems.length === 0 && noOrderReason && !photoUri) {
      Alert.alert('Foto Bukti', 'Lampirkan foto bukti tidak order dulu di langkah Foto & Review.');
      return false;
    }
    return true;
  };

  const save = async () => {
    if (!validateForSave()) return;
    // Operating-hours warning (confirm-to-continue, never a hard block).
    if (!hoursBypassRef.current && outletId != null) {
      const oh = outlets.find((x) => x.id === outletId);
      if (oh?.openHour && oh?.closeHour) {
        const now = new Date();
        const cur = now.getHours() * 60 + now.getMinutes();
        const [oph, opm] = oh.openHour.split(':').map(Number);
        const [och, ocm] = oh.closeHour.split(':').map(Number);
        const open = oph * 60 + opm;
        const close = och * 60 + ocm;
        const inside = close > open ? cur >= open && cur < close : cur >= open || cur < close;
        if (!inside) {
          return Alert.alert(
            'Di luar jam operasional',
            `Outlet buka ${oh.openHour}–${oh.closeHour}. Tetap simpan order?`,
            [
              { text: 'Batal', style: 'cancel' },
              { text: 'Tetap Simpan', onPress: () => { hoursBypassRef.current = true; void save(); } },
            ],
          );
        }
      }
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
      // Server recomputes subtotal, discount, PPN and grand total from the
      // lines; these are the inputs it uses.
      discountTotal: discountValue,
      taxRate,
      docKind,
      outletId,
      nonPjp: isNonPjpOrder,
      // Photo is a local reference — kept on-device until an upload endpoint exists.
      photoUri: photoUri ?? null,
      photoUrl: uploadedPhotoUrl,
      gps: gpsFix ? { latitude: gpsFix.latitude, longitude: gpsFix.longitude, accuracy: gpsFix.accuracy } : null,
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
    setSaveError(null);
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
      const message = e?.message ?? 'Dokumen tidak dapat disimpan';
      setSaveError(message);
      Alert.alert('Gagal', message);
    } finally {
      setSaving(false);
      setShowSummary(false);
    }
  };

  // Last step with items: show the order summary confirmation first. Without
  // items (no-order visit) save directly — there is nothing to itemize.
  const handleFinalPress = () => {
    if (!validateForSave()) return;
    if (orderLines.length > 0) setShowSummary(true);
    else void save();
  };

  const selectedOutlet = outlets.find((o) => o.id === outletId);
  const activeSkuCount = orderItems.filter((it) => it.karton + it.box + it.pcs > 0).length;
  const bonusTotal = Object.values(bonusQty).reduce((sum, q) => sum + q, 0);
  const principalName = (principalId: number) =>
    principals.find((p) => p.id === principalId)?.name;

  // Picker option lists are built once per relevant change, not per render:
  // 15k products / 6k outlets made every keystroke in this form allocate anew.
  const outletOptions = useMemo(
    () => selectableOutlets.map((o) => ({
      id: o.id,
      label: `${o.id} • ${o.name}`,
      selected: o.id === outletId,
    })),
    [selectableOutlets, outletId],
  );
  const productOptions = useMemo(
    () => catalogByPrincipal.map((b) => ({
      id: b.id,
      label: b.name,
      sublabel: `${principalName(b.principalId) ?? 'Tanpa principal'} • Ktn ${formatCurrency(b.priceKarton ?? 0)} • Box ${formatCurrency(b.priceBox ?? 0)} • Pcs ${formatCurrency(b.pricePcs ?? 0)}`,
      selected: orderItems.some((it) => it.productId === b.id),
    })),
    [catalogByPrincipal, orderItems], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <View style={styles.container}>
      {/* Header: back, title, outlet line, GPS pill */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke Orders"
          >
            <BackIcon size={20} color="#111827" />
          </TouchableOpacity>

          <View style={styles.headerTitle}>
            <HeadlineMd numberOfLines={1}>Order Entry</HeadlineMd>
            <Mono numberOfLines={1}>
              {selectedOutlet
                ? `${selectedOutlet.id} • ${selectedOutlet.name}`
                : 'Pilih outlet dari rencana supervisor'}
            </Mono>
          </View>
        </View>

        <View style={[styles.gpsPill, gpsFix ? styles.gpsPillOk : styles.gpsPillOff]}>
          <View style={[styles.gpsDot, { backgroundColor: gpsFix ? '#16A34A' : '#D97706' }]} />
          <Mono numberOfLines={1} style={{ color: gpsFix ? '#006E2D' : '#92400E' }}>
            {gpsStatusLabel(gpsFix)}
          </Mono>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {/* 3-step wizard progress */}
        <View style={styles.wizardCard}>
          {STEPS.map(({ n, label }) => {
            const completed = n < step;
            const active = n === step;
            return (
              <TouchableOpacity
                key={n}
                onPress={() => setStep(n)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.wizardStep, active && styles.wizardStepActive]}
              >
                <View style={[
                  styles.wizardNum,
                  completed && styles.wizardNumDone,
                  active && styles.wizardNumActive,
                ]}>
                  {completed ? (
                    <CheckIcon size={12} color="#111827" />
                  ) : (
                    <LabelSm style={{ color: active ? '#111827' : '#475569' }}>{n}</LabelSm>
                  )}
                </View>
                <LabelSm
                  numberOfLines={1}
                  style={{ color: active ? '#FFFFFF' : completed ? '#111827' : '#475569' }}
                >
                  {label}
                </LabelSm>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Error banner (shown when saving fails) */}
        {saveError && (
          <View style={styles.errorBanner}>
            <Mono numberOfLines={2} style={{ color: '#991B1B', flex: 1 }}>
              {saveError}
            </Mono>
            <TouchableOpacity onPress={() => setSaveError(null)}>
              <LabelSm style={{ color: '#991B1B', textDecorationLine: 'underline' }}>Tutup</LabelSm>
            </TouchableOpacity>
          </View>
        )}

        {/* Mini preview of step 1 once it is behind us */}
        {step > 1 && (
          <View style={styles.miniPreview}>
            <View style={styles.miniLeft}>
              <View style={styles.miniCheck}>
                <CheckIcon size={12} color="#111827" />
              </View>
              <View style={styles.miniText}>
                <LabelSm numberOfLines={1}>1. Outlet & Info</LabelSm>
                <Mono numberOfLines={1}>
                  {selectedOutlet ? `${selectedOutlet.id} • ${selectedOutlet.name}` : 'Outlet belum dipilih'}
                  {' • '}
                  {wilayah.trim() || 'Tanpa wilayah'}
                </Mono>
              </View>
            </View>
            <LabelSm style={{ color: selectedOutlet ? '#1E40AF' : '#92400E' }}>
              {selectedOutlet ? 'Terverifikasi' : 'Belum lengkap'}
            </LabelSm>
          </View>
        )}

        {/* Step 1: Outlet & Info */}
        {step === 1 && (
          <Card variant="outlined" padding="lg" style={styles.card}>
            <View style={styles.cardHeader}>
              <Title>1. Outlet & Info</Title>
            </View>

            <LabelSm style={styles.fieldLabel}>Salesman</LabelSm>
            <Mono style={{ color: '#111827' }}>{salesman}</Mono>

            <LabelSm style={styles.fieldLabel}>Wilayah</LabelSm>
            <TextInput
              style={styles.input}
              value={wilayah}
              onChangeText={setWilayah}
              placeholder="Wilayah / territory"
              placeholderTextColor="#94A3B8"
            />

            <LabelSm style={styles.fieldLabel}>Outlet (rencana supervisor dulu, lalu outlet lain)</LabelSm>
            {selectableOutlets.length > 0 ? (
              <TouchableOpacity
                style={styles.dropdownBtn}
                onPress={() => setPicker('outlet')}
                accessibilityRole="button"
                accessibilityLabel="Pilih outlet"
              >
                <LabelSm numberOfLines={1} style={{ flex: 1, color: selectedOutlet ? '#111827' : '#94A3B8' }}>
                  {selectedOutlet ? `${selectedOutlet.id} • ${selectedOutlet.name}` : 'Pilih outlet…'}
                </LabelSm>
                <ChevronDownIcon size={16} color="#475569" />
              </TouchableOpacity>
            ) : (
              <BodySm style={styles.hint}>Belum ada outlet di-assign. Hubungi supervisor.</BodySm>
            )}
            {outletId != null && isNonPjpOrder && (
              <BodySm style={{ color: '#B45309' }}>Non PJP: outlet di luar rencana hari ini. Order tetap dicatat dan ditandai untuk supervisor.</BodySm>
            )}
          </Card>
        )}

        {/* Step 2: Products & prices */}
        {step === 2 && catalog.length > 0 && (
          <>
            <Card variant="outlined" padding="lg" style={styles.card}>
              <View style={styles.pickerRow}>
                <TouchableOpacity
                  style={[styles.dropdownBtn, styles.pickerBtn]}
                  onPress={() => setPicker('principal')}
                  accessibilityRole="button"
                  accessibilityLabel="Pilih principal"
                >
                  <LabelSm numberOfLines={1} style={{ flex: 1 }}>
                    {principalFilter === 'all' ? 'Semua Principal' : (principalName(principalFilter) ?? 'Principal')}
                  </LabelSm>
                  <ChevronDownIcon size={16} color="#475569" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.dropdownBtn, styles.pickerBtn]}
                  onPress={() => setPicker('product')}
                  accessibilityRole="button"
                  accessibilityLabel="Pilih produk"
                >
                  <LabelSm numberOfLines={1} style={{ flex: 1 }}>Pilih Produk</LabelSm>
                  <ChevronDownIcon size={16} color="#475569" />
                </TouchableOpacity>
              </View>
              <View style={styles.quickRow}>
                <TouchableOpacity
                  style={[styles.chip, styles.quickChip]}
                  onPress={repeatLastOrder}
                  accessibilityRole="button"
                  accessibilityLabel="Muat order terakhir outlet ini"
                >
                  <LabelSm>Pesan Ulang Terakhir</LabelSm>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, styles.quickChip]}
                  onPress={openScanner}
                  accessibilityRole="button"
                  accessibilityLabel="Scan barcode produk"
                >
                  <LabelSm>Scan Barcode</LabelSm>
                </TouchableOpacity>
              </View>
              <Mono style={styles.skuCount}>{activeSkuCount} SKU Aktif • {orderItems.length} dipilih</Mono>
            </Card>

            {/* Empty cart state with no-order reasons */}
            {orderItems.length === 0 && (
              <View style={styles.emptyCart}>
                <View style={styles.emptyIcon}>
                  <PackageIcon size={20} color="#475569" />
                </View>
                <Title>Keranjang Order Kosong</Title>
                <BodySm style={styles.emptyText}>
                  Tambahkan minimal 1 Karton, Box, atau Pcs pada produk di atas untuk menghitung total faktur.
                </BodySm>

                <View style={styles.reasonBlock}>
                  <BodySm>Tidak ada order? Pilih alasan:</BodySm>
                  <View style={styles.reasonRow}>
                    {NO_ORDER_REASONS.map((reason) => (
                      <TouchableOpacity
                        key={reason}
                        onPress={() => setNoOrderReason((prev) => (prev === reason ? null : reason))}
                        style={[styles.chip, noOrderReason === reason && styles.chipActive]}
                      >
                        <LabelSm style={{ color: noOrderReason === reason ? '#FFFFFF' : '#475569' }}>
                          {reason}
                        </LabelSm>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {!!noOrderReason && (
                    <BodySm style={styles.emptyText}>
                      Lanjut ke langkah Foto &amp; Review untuk melampirkan foto bukti tidak order (wajib).
                    </BodySm>
                  )}
                </View>
              </View>
            )}

            {/* Selected SKU cards with multi-unit steppers */}
            {orderItems.map((it) => {
              const b = brandById(it.productId)!;
              return (
                <View key={it.productId} style={styles.skuCard}>
                  <View style={styles.skuHeader}>
                    <View style={styles.skuTitle}>
                      <Title numberOfLines={1}>{b.name}</Title>
                      <Mono numberOfLines={1}>
                        SKU-{String(b.id).padStart(2, '0')} • {principalName(b.principalId) ?? 'Tanpa principal'}
                      </Mono>
                    </View>
                    <Mono style={styles.skuTotal}>{formatCurrency(lineTotal(b, it))}</Mono>
                  </View>

                  <View style={styles.unitGrid}>
                    {([
                      ['karton', 'KARTON', b.priceKarton],
                      ['box', 'BOX', b.priceBox],
                      ['pcs', 'PCS', b.pricePcs],
                    ] as const).map(([unit, label, price]) => (
                      <View key={unit} style={styles.unitBox}>
                        <LabelSm>{label}</LabelSm>
                        <Mono>{formatCurrency(price)}</Mono>
                        <View style={styles.stepperRow}>
                          <TouchableOpacity
                            style={styles.stepBtn}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={() => setQty(it.productId, unit, -1)}
                            accessibilityRole="button"
                            accessibilityLabel={`Kurangi ${label} ${b.name}`}
                          >
                            <MinusIcon size={14} color="#111827" />
                          </TouchableOpacity>
                          <Mono style={styles.stepQty}>{it[unit]}</Mono>
                          <TouchableOpacity
                            style={[styles.stepBtn, styles.stepBtnPlus]}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={() => setQty(it.productId, unit, 1)}
                            accessibilityRole="button"
                            accessibilityLabel={`Tambah ${label} ${b.name}`}
                          >
                            <PlusIcon size={14} color="#FFFFFF" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>

                  <View style={styles.itemDiscRow}>
                    <LabelSm style={styles.mutedLabel}>Diskon item (Rp)</LabelSm>
                    <TextInput
                      style={styles.itemDiscInput}
                      value={itemDiscounts[it.productId] ?? ''}
                      onChangeText={(v) => setItemDiscounts((prev) => ({ ...prev, [it.productId]: v }))}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>

                  <View style={styles.bonusRow}>
                    <LabelSm style={styles.mutedLabel}>Bonus • PCS</LabelSm>
                    <View style={styles.stepperInline}>
                      <TouchableOpacity
                        style={styles.stepBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => setBonusQty((prev) => ({ ...prev, [it.productId]: Math.max(0, (prev[it.productId] ?? 0) - 1) }))}
                        accessibilityRole="button"
                        accessibilityLabel={`Kurangi Bonus ${b.name}`}
                      >
                        <MinusIcon size={14} color="#111827" />
                      </TouchableOpacity>
                      <Mono style={styles.stepQty}>{bonusQty[it.productId] ?? 0}</Mono>
                      <TouchableOpacity
                        style={[styles.stepBtn, styles.stepBtnPlus]}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => setBonusQty((prev) => ({ ...prev, [it.productId]: (prev[it.productId] ?? 0) + 1 }))}
                        accessibilityRole="button"
                        accessibilityLabel={`Tambah Bonus ${b.name}`}
                      >
                        <PlusIcon size={14} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </>
        )}

        {/* Step 3: Photo & review */}
        {step === 3 && (
          <>
            {/* Proof photo */}
            <Card variant="outlined" padding="lg" style={styles.card}>
              <View style={styles.cardHeader}>
                <Title>3. Foto & Review</Title>
                {photoUri
                  ? <StatusBadge status="success" label="Foto siap" />
                  : <Mono>Opsional</Mono>}
              </View>

              <View style={styles.photoSlot}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.photoImage} />
                ) : (
                  <TouchableOpacity style={styles.photoPlaceholder} onPress={takePhoto}>
                    <PackageIcon size={22} color="#1E40AF" />
                    <BodySm>Ambil foto bukti order</BodySm>
                  </TouchableOpacity>
                )}

                <View style={styles.photoOverlay}>
                  <Mono numberOfLines={1} style={{ color: '#FFFFFF', flex: 1 }}>
                    {selectedOutlet ? `${selectedOutlet.id} • ${selectedOutlet.name}` : 'Outlet belum dipilih'}
                  </Mono>
                  <Mono style={{ color: '#FFFFFF' }}>{gpsStatusLabel(gpsFix)}</Mono>
                </View>

                {photoUri ? (
                  <>
                    <TouchableOpacity
                      style={styles.photoCaptureBtn}
                      onPress={takePhoto}
                      accessibilityRole="button"
                      accessibilityLabel="Ambil ulang foto bukti order"
                    >
                      <PackageIcon size={16} color="#84CC16" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.photoDeleteBtn}
                      onPress={() => setPhotoUri(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Hapus foto"
                    >
                      <LabelSm style={{ color: '#FFFFFF' }}>Hapus</LabelSm>
                    </TouchableOpacity>
                  </>
                ) : null}
              </View>

              <BodySm>Foto diunggah ke server saat order disimpan (mode online).</BodySm>
            </Card>

            {/* Price summary */}
            {orderItems.length > 0 && (
              <Card variant="outlined" padding="lg" style={styles.card}>
                <View style={styles.cardHeader}>
                  <Title>Ringkasan Harga</Title>
                  <Mono>PPN {taxRate}%</Mono>
                </View>

                <View style={styles.summaryRow}>
                  <BodySm>Subtotal</BodySm>
                  <Mono style={styles.summaryValue}>{formatCurrency(orderTotal)}</Mono>
                </View>

                <View style={styles.summaryRow}>
                  <BodySm>Diskon (Rp)</BodySm>
                  <TextInput
                    style={styles.discountInput}
                    value={discount}
                    onChangeText={setDiscount}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                <View style={styles.summaryRow}>
                  <BodySm>PPN</BodySm>
                  <View style={styles.ppnChips}>
                    {[0, 11].map((rate) => (
                      <TouchableOpacity
                        key={rate}
                        onPress={() => setTaxRate(rate)}
                        style={[styles.chip, taxRate === rate && styles.chipActive]}
                      >
                        <LabelSm style={{ color: taxRate === rate ? '#FFFFFF' : '#475569' }}>
                          {rate}%
                        </LabelSm>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Mono style={styles.summaryValue}>{formatCurrency(taxValue)}</Mono>
                </View>

                <View style={styles.summaryRow}>
                  <BodySm>Bonus</BodySm>
                  <Mono style={{ color: '#006E2D' }}>+{bonusTotal} PCS</Mono>
                </View>

                <View style={[styles.summaryRow, styles.grandRow]}>
                  <Title>Grand Total</Title>
                  <HeadlineMd style={{ color: '#1E40AF' }}>{formatCurrency(grandTotal)}</HeadlineMd>
                </View>
              </Card>
            )}

            {/* Order meta */}
            <Card variant="outlined" padding="lg" style={styles.card}>
              <View style={styles.cardHeader}>
                <Title>Info Pesanan</Title>
                <Mono>{orderType}</Mono>
              </View>

              <LabelSm style={styles.fieldLabel}>PONO / No. Pesanan</LabelSm>
              <TextInput
                style={styles.input}
                value={pono}
                onChangeText={setPono}
                placeholder="Nomor pesanan (opsional)"
                placeholderTextColor="#94A3B8"
              />

              <View style={styles.metaRow}>
                <View style={styles.metaCol}>
                  <LabelSm style={styles.fieldLabel}>TOP (hari)</LabelSm>
                  <TextInput
                    style={styles.input}
                    value={topDays}
                    onChangeText={setTopDays}
                    placeholder="30"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.metaCol}>
                  <LabelSm style={styles.fieldLabel}>Tanggal Kirim</LabelSm>
                  <TextInput
                    style={styles.input}
                    value={deliveryDate}
                    onChangeText={setDeliveryDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              </View>

              <LabelSm style={styles.fieldLabel}>Tipe Order</LabelSm>
              <View style={styles.wrapRow}>
                {['Reguler', 'Back Order', 'Topping Up'].map((t) => (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setOrderType(t)}
                    style={[styles.chip, orderType === t && styles.chipActive]}
                  >
                    <LabelSm style={{ color: orderType === t ? '#FFFFFF' : '#475569' }}>{t}</LabelSm>
                  </TouchableOpacity>
                ))}
              </View>

              <LabelSm style={styles.fieldLabel}>Split Invoice (Rp, opsional)</LabelSm>
              <TextInput
                style={styles.input}
                value={splitInvoice}
                onChangeText={setSplitInvoice}
                placeholder="0"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
              />
            </Card>

            {/* Recipient */}
            <Card variant="outlined" padding="lg" style={styles.card}>
              <LabelSm style={styles.fieldLabel}>Nama Penerima / Penanda Tangan</LabelSm>
              <TextInput
                style={styles.input}
                value={recipientName}
                onChangeText={setRecipientName}
                placeholder="Nama penerima order"
                placeholderTextColor="#94A3B8"
              />
            </Card>
          </>
        )}
      </ScrollView>

      {/* Sticky checkout sheet */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.breakdownRow}
          onPress={() => setBreakdownOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: breakdownOpen }}
        >
          <Mono numberOfLines={breakdownOpen ? 3 : 1} style={styles.breakdownText}>
            Subtotal {formatCurrency(orderTotal)} • Diskon -{formatCurrency(discountValue)} • PPN {taxRate}% {formatCurrency(taxValue)}
          </Mono>
          {breakdownOpen
            ? <ChevronUpIcon size={16} color="#475569" />
            : <ChevronDownIcon size={16} color="#475569" />}
        </TouchableOpacity>

        <View style={styles.totalRow}>
          <View style={styles.totalMeta}>
            <BodySm>Grand Total</BodySm>
            <View style={styles.syncLine}>
              <View style={[styles.syncDot, { backgroundColor: isOnline ? '#16A34A' : '#D97706' }]} />
              <Mono numberOfLines={1} style={{ color: isOnline ? '#006E2D' : '#92400E' }}>
                {isOnline ? 'Online' : 'Offline'} • tersimpan otomatis
              </Mono>
            </View>
          </View>
          <HeadlineMd>{formatCurrency(grandTotal)}</HeadlineMd>
        </View>

        <View style={styles.footerActions}>
          {step > 1 && (
            <Button
              variant="outlined"
              onPress={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
              disabled={saving}
            >
              Kembali
            </Button>
          )}
          <TouchableOpacity
            style={[styles.cta, saving && styles.ctaBusy]}
            onPress={step < 3 ? nextStep : handleFinalPress}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={step < 3 ? 'Lanjut ke langkah berikutnya' : 'Kirim order'}
          >
            <LabelSm style={styles.ctaLabel}>
              {step < 3 ? 'Lanjut' : saving ? 'Menyimpan…' : 'Kirim Order'}
            </LabelSm>
            <View style={styles.ctaIcon}>
              {saving
                ? <ActivityIndicator size="small" color="#111827" />
                : <ChevronRightIcon size={18} color="#111827" />}
            </View>
          </TouchableOpacity>
        </View>
      </View>

      <SearchableSelect
        visible={picker === 'outlet'}
        title="Pilih Outlet"
        placeholder="Cari outlet…"
        options={outletOptions}
        emptyText="Outlet tidak ditemukan."
        onSelect={(id) => setOutletId(Number(id))}
        onClose={() => setPicker(null)}
      />
      <SearchableSelect
        visible={picker === 'principal'}
        title="Pilih Principal"
        placeholder="Cari principal…"
        options={[
          { id: 'all', label: 'Semua Principal', selected: principalFilter === 'all' },
          ...principals.map((p) => ({ id: p.id, label: p.name, selected: p.id === principalFilter })),
        ]}
        emptyText="Principal tidak ditemukan."
        onSelect={(id) => setPrincipalFilter(id === 'all' ? 'all' : Number(id))}
        onClose={() => setPicker(null)}
      />
      <SearchableSelect
        visible={picker === 'product'}
        title="Pilih Produk"
        placeholder="Cari SKU atau nama produk…"
        multi
        options={productOptions}
        emptyText="Produk tidak ditemukan."
        onSelect={(id) => toggleProduct(Number(id))}
        onClose={() => setPicker(null)}
      />
      {scanning && CameraViewComp && (
        <View style={styles.scannerOverlay}>
          <CameraViewComp style={{ flex: 1 }} onBarcodeScanned={handleBarcode} />
          <TouchableOpacity
            style={styles.scannerClose}
            onPress={() => setScanning(false)}
            accessibilityRole="button"
            accessibilityLabel="Tutup scanner"
          >
            <LabelSm style={{ color: '#FFFFFF' }}>Tutup Scanner</LabelSm>
          </TouchableOpacity>
        </View>
      )}

      {/* Order summary confirmation: outlet, per-line qty/price/amount, totals */}
      <Modal
        visible={showSummary}
        transparent
        animationType="slide"
        onRequestClose={() => { if (!saving) setShowSummary(false); }}
      >
        <View style={styles.summaryBackdrop}>
          <View style={styles.summarySheet}>
            <Title>Konfirmasi Order</Title>
            <BodySm style={{ color: '#475569' }}>
              {selectedOutlet?.name ?? `Outlet #${outletId ?? '-'}`}
            </BodySm>

            <FlatList
              style={styles.summaryList}
              data={orderLines}
              keyExtractor={(l, i) => `${l.productId}-${l.uom}-${i}`}
              initialNumToRender={8}
              windowSize={7}
              removeClippedSubviews
              renderItem={({ item }) => (
                <View style={styles.summaryLineRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <BodySm numberOfLines={2}>{item.productName}</BodySm>
                    {item.uom === 'Bonus' ? (
                      <Mono style={{ color: '#15803D', fontSize: 11 }}>Bonus {item.qty} {item.uom}</Mono>
                    ) : (
                      <Mono style={{ color: '#64748B', fontSize: 11 }}>
                        {item.qty} {item.uom} × {formatCurrency(item.unitPrice)}
                        {item.discount > 0 ? ` (diskon −${formatCurrency(item.discount)})` : ''}
                      </Mono>
                    )}
                  </View>
                  <Mono>{formatCurrency(item.amount)}</Mono>
                </View>
              )}
            />

            <View style={styles.summaryTotals}>
              <View style={styles.summaryTotalRow}>
                <BodySm style={{ color: '#475569' }}>Subtotal</BodySm>
                <Mono>{formatCurrency(orderTotal)}</Mono>
              </View>
              {discountValue > 0 && (
                <View style={styles.summaryTotalRow}>
                  <BodySm style={{ color: '#475569' }}>Diskon</BodySm>
                  <Mono style={{ color: '#DC2626' }}>-{formatCurrency(discountValue)}</Mono>
                </View>
              )}
              {taxRate > 0 && (
                <View style={styles.summaryTotalRow}>
                  <BodySm style={{ color: '#475569' }}>PPN {taxRate}%</BodySm>
                  <Mono>{formatCurrency(taxValue)}</Mono>
                </View>
              )}
              <View style={[styles.summaryTotalRow, styles.summaryGrandRow]}>
                <Title>Grand Total</Title>
                <HeadlineMd>{formatCurrency(grandTotal)}</HeadlineMd>
              </View>
            </View>

            <View style={styles.summaryActions}>
              <Button
                variant="outlined"
                onPress={() => setShowSummary(false)}
                disabled={saving}
              >
                Kembali
              </Button>
              <TouchableOpacity
                style={[styles.cta, saving && styles.ctaBusy]}
                onPress={() => void save()}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Kirim order sekarang"
              >
                <LabelSm style={styles.ctaLabel}>
                  {saving ? 'Mengirim…' : 'Kirim Order'}
                </LabelSm>
                <View style={styles.ctaIcon}>
                  {saving
                    ? <ActivityIndicator size="small" color="#111827" />
                    : <ChevronRightIcon size={18} color="#111827" />}
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0', backgroundColor: '#F8FAFC',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: { flex: 1, minWidth: 0, gap: 1 },
  gpsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 9999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4,
  },
  gpsPillOk: { backgroundColor: '#F6FFF1', borderColor: '#16A34A4D' },
  gpsPillOff: { backgroundColor: '#FFFBEB', borderColor: '#D977064D' },
  gpsDot: { width: 8, height: 8, borderRadius: 4 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, gap: 12 },
  wizardCard: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0',
    padding: 12,
  },
  wizardStep: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingHorizontal: 4, paddingVertical: 6, borderRadius: 12,
  },
  wizardStepActive: { backgroundColor: '#111827', borderWidth: 2, borderColor: '#84CC16' },
  wizardNum: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: '#F1F5F9',
    borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center', alignItems: 'center',
  },
  wizardNumDone: { backgroundColor: '#84CC16', borderColor: '#84CC16' },
  wizardNumActive: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#84CC16', borderColor: '#84CC16' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#DC26264D',
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8,
  },
  miniPreview: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  miniLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  miniCheck: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: '#84CC16',
    justifyContent: 'center', alignItems: 'center',
  },
  miniText: { flex: 1, minWidth: 0, gap: 1 },
  card: { gap: 10 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fieldLabel: { color: '#475569' },
  input: {
    fontFamily: FONT.regular,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 14, color: '#111827',
  },
  chipRow: { flexDirection: 'row', gap: 6, paddingRight: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    minHeight: 40,
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
  },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickChip: { flex: 1 },
  scannerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 },
  summaryBackdrop: {
    flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.55)',
  },
  summarySheet: {
    backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24, gap: 10,
    maxHeight: '88%',
  },
  summaryList: { flexGrow: 0 },
  summaryLineRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  summaryTotals: { gap: 4, paddingTop: 4 },
  summaryTotalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryGrandRow: { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 8, marginTop: 4 },
  summaryActions: { flexDirection: 'row', gap: 10, alignItems: 'stretch', paddingTop: 8 },
  scannerClose: {
    position: 'absolute', bottom: 32, alignSelf: 'center',
    backgroundColor: '#111827', borderRadius: 9999, paddingHorizontal: 20, paddingVertical: 12,
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  hint: { color: '#475569' },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, paddingHorizontal: 12, height: 44,
  },
  searchInput: { fontFamily: FONT.regular, flex: 1, fontSize: 14, color: '#111827' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandScroll: { flex: 1 },
  skuCount: { color: '#475569', flexShrink: 0 },
  dropdownBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#FFFFFF',
  },
  pickerRow: { flexDirection: 'row', gap: 8 },
  pickerBtn: { flex: 1 },
  emptyCart: {
    alignItems: 'center', gap: 8, padding: 20,
    backgroundColor: '#FFFFFF', borderRadius: 16,
    borderWidth: 1, borderStyle: 'dashed', borderColor: '#94A3B8',
  },
  emptyIcon: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9',
    justifyContent: 'center', alignItems: 'center',
  },
  emptyText: { textAlign: 'center' },
  reasonBlock: { alignSelf: 'stretch', gap: 6, marginTop: 4 },
  reasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skuCard: {
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0',
    padding: 12, gap: 10,
    shadowColor: '#111827', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04, shadowRadius: 10, elevation: 2,
  },
  skuHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  skuTitle: { flex: 1, minWidth: 0, gap: 1 },
  skuTotal: { color: '#006E2D', fontWeight: '600', flexShrink: 0 },
  unitGrid: { flexDirection: 'row', gap: 6 },
  unitBox: {
    flex: 1, alignItems: 'center', gap: 4,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 12, padding: 8,
  },
  stepperRow: {
    width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 2,
  },
  stepperInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    justifyContent: 'center', alignItems: 'center',
  },
  stepBtnPlus: { backgroundColor: '#111827', borderColor: '#111827' },
  stepQty: {
    minWidth: 20, textAlign: 'center', color: '#111827',
    fontWeight: '600', fontSize: 14,
  },
  itemDiscRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemDiscInput: {
    flex: 1, fontFamily: FONT.regular, textAlign: 'right',
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    fontSize: 13, color: '#111827',
  },
  mutedLabel: { color: '#475569' },
  bonusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metaRow: { flexDirection: 'row', gap: 8 },
  metaCol: { flex: 1, gap: 4 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photoSlot: {
    width: '100%', aspectRatio: 4 / 3, borderRadius: 12, overflow: 'hidden',
    backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0',
  },
  photoImage: { width: '100%', height: '100%' },
  photoPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 6 },
  photoOverlay: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    backgroundColor: 'rgba(17,24,39,0.8)', paddingHorizontal: 8, paddingVertical: 6,
  },
  photoCaptureBtn: {
    position: 'absolute', top: 8, right: 8,
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#111827',
    justifyContent: 'center', alignItems: 'center',
  },
  photoDeleteBtn: {
    position: 'absolute', top: 8, left: 8,
    borderRadius: 9999, backgroundColor: 'rgba(17,24,39,0.8)',
    paddingHorizontal: 10, paddingVertical: 4,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  summaryValue: { color: '#111827', fontWeight: '600' },
  discountInput: {
    flex: 1, marginLeft: 12, textAlign: 'right', fontFamily: FONT.regular,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 6,
    fontSize: 13, color: '#111827',
  },
  ppnChips: { flexDirection: 'row', gap: 6, marginLeft: 'auto' },
  grandRow: { paddingTop: 10, marginTop: 2, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  sectionTitle: { marginTop: 8, marginBottom: -4 },
  compactCard: { gap: 8 },
  golRowInputs: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  golInput: { flex: 1 },
  minusBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#FEF2F2', justifyContent: 'center', alignItems: 'center',
  },
  addRowBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8, paddingHorizontal: 4,
  },
  footer: {
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8,
    shadowColor: '#111827', shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.1, shadowRadius: 28, elevation: 12,
  },
  breakdownRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  breakdownText: { flex: 1, color: '#475569' },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  totalMeta: { flex: 1, minWidth: 0, gap: 2 },
  syncLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  syncDot: { width: 6, height: 6, borderRadius: 3 },
  footerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cta: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#111827', borderRadius: 9999,
    paddingLeft: 16, paddingRight: 6, paddingVertical: 6,
  },
  ctaBusy: { opacity: 0.75 },
  ctaLabel: { color: '#FFFFFF', flex: 1, textAlign: 'center' },
  ctaIcon: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#84CC16',
    justifyContent: 'center', alignItems: 'center',
  },
});

export default OrderEntryScreen;
