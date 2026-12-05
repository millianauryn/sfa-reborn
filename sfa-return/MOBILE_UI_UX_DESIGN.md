# SFA Return - Mobile UI/UX Design Specification

## Overview

This document defines the complete UI/UX design for the SFA Return mobile application. Based on the ESKAMOBILE reference analysis and modern mobile UX best practices for field sales applications.

---

## 🎨 Design System

### Color Palette

```css
/* Primary Brand Colors */
--color-primary: #007AFF;           /* Primary actions, links */
--color-primary-dark: #0056CC;      /* Pressed states */
--color-primary-light: #E8F0FE;     /* Backgrounds, highlights */

/* Semantic Colors */
--color-success: #34C759;           /* Success, completed, online */
--color-warning: #FF9500;           /* Warning, sync pending, slow */
--color-error: #FF3B30;             /* Errors, destructive actions */
--color-info: #007AFF;              /* Information, neutral actions */

/* Neutral Grays */
--color-gray-50:  #F5F5F5;          /* Page backgrounds */
--color-gray-100: #EEEEEE;          /* Borders, dividers */
--color-gray-200: #DDDDDD;          /* Disabled, placeholders */
--color-gray-300: #CCCCCC;          /* Secondary text */
--color-gray-400: #999999;          /* Tertiary text */
--color-gray-500: #666666;          /* Secondary labels */
--color-gray-600: #444444;          /* Body text */
--color-gray-700: #333333;          /* Primary text */
--color-gray-800: #1A1A1A;          /* Headlines */
--color-gray-900: #000000;          /* Maximum contrast */

--color-white:    #FFFFFF;
--color-black:    #000000;

/* Status Colors (Route Classification) */
--color-route:        #000000;      /* Route visits (black dot) */
--color-non-route:    #FF3B30;      /* Non-route visits (red dot) */
--color-non-territory: #FF3B30;     /* Non-territory (red dot) */
```

### Typography

```css
/* Font Families */
--font-primary: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
--font-mono:    'JetBrains Mono', 'SF Mono', monospace;

/* Type Scale */
--text-xs:      11px;  /* Labels, captions */
--text-sm:      13px;  /* Secondary text, labels */
--text-base:    15px;  /* Body text */
--text-lg:      17px;  /* Large body, list items */
--text-xl:      20px;  /* Section headers */
--text-2xl:     24px;  /* Screen titles */
--text-3xl:     28px;  /* Hero titles */
--text-4xl:     34px;  /* Landing page */

/* Font Weights */
--weight-normal:  400;
--weight-medium:  500;
--weight-semibold: 600;
--weight-bold:    700;

/* Line Heights */
--leading-tight:  1.2;   /* Headlines */
--leading-normal: 1.5;   /* Body text */
--leading-relaxed: 1.6;  /* Long-form text */
```

### Spacing System (4px Base)

```css
--space-1:  4px;
--space-2:  8px;
--space-3:  12px;
--space-4:  16px;
--space-5:  20px;
--space-6:  24px;
--space-8:  32px;
--space-10: 40px;
--space-12: 48px;
--space-16: 64px;
```

### Border Radius

```css
--radius-sm:  4px;   /* Buttons, inputs */
--radius-md:  8px;   /* Cards, modals */
--radius-lg:  12px;  /* Large cards, sheets */
--radius-xl:  16px;  /* Modals, bottom sheets */
--radius-full: 9999px; /* Pills, badges, avatars */
```

### Shadows

```css
--shadow-sm:  0 1px 2px rgba(0,0,0,0.05);
--shadow-md:  0 2px 8px rgba(0,0,0,0.08);
--shadow-lg:  0 4px 16px rgba(0,0,0,0.12);
--shadow-xl:  0 8px 24px rgba(0,0,0,0.16);
```

---

## 🧩 Component Library

### Buttons

```tsx
// Primary - Main actions
<Button variant="primary" size="md">
  <Text>Simpan Order</Text>
</Button>

// Secondary - Alternative actions
<Button variant="secondary" size="md">
  <Text>Batal</Text>
</Button>

// Outline - Less prominent
<Button variant="outline" size="md">
  <Text>Lihat Detail</Text>
</Button>

// Destructive - Dangerous actions
<Button variant="destructive" size="md">
  <Text>Hapus</Text>
</Button>

// Ghost - Minimal
<Button variant="ghost" size="sm">
  <Text>Lihat Semua</Text>
</Button>

// Sizes
size="sm"  // 32px height, 12px padding, 12px font
size="md"  // 44px height, 16px padding, 14px font (default)
size="lg"  // 52px height, 20px padding, 16px font
```

### Input Fields

```tsx
<Input
  label="Nama Outlet"
  placeholder="Masukkan nama outlet"
  value={value}
  onChangeText={setValue}
  error={errorMessage}
  helperText="Minimal 3 karakter"
  leftIcon={<SearchIcon />}
  rightIcon={<ClearIcon />}
/>

// Variants
- Default: Standard outline
- Filled: Background fill
- Underline: Minimal underline only
```

### Cards

```tsx
// Standard Card
<Card>
  <Card.Header>
    <Text variant="lg" weight="semibold">Toko Sumber Rezeki</Text>
    <Badge variant="route">ROUTE</Badge>
  </Card.Header>
  <Card.Body>
    <Text variant="sm" color="gray-500">OUT-JKT-001</Text>
    <Text variant="sm" color="gray-400">Jl. Raya Bekasi No. 10</Text>
  </Card.Body>
  <Card.Footer>
    <Button variant="outline" size="sm">Lihat</Button>
    <Button variant="primary" size="sm">Order</Button>
  </Card.Footer>
</Card>

// List Item Card (compact)
<ListItemCard
  title="Toko Sumber Rezeki"
  subtitle="OUT-JKT-001 • Jl. Raya Bekasi No. 10"
  badge={{ text: "ROUTE", variant: "route" }}
  onPress={handlePress}
  rightAction={<ChevronRightIcon />}
/>
```

### Badges

```tsx
<Badge variant="route">ROUTE</Badge>           // Black
<Badge variant="nonRoute">NON-ROUTE</Badge>     // Red
<Badge variant="nonTerritory">NON-TERRITORY</Badge> // Red
<Badge variant="success">SYNCED</Badge>         // Green
<Badge variant="warning">PENDING</Badge>        // Orange
<Badge variant="info">OFFLINE</Badge>           // Blue
<Badge variant="neutral">DRAFT</Badge>          // Gray
```

### Form Elements

```tsx
// Quantity Input (Karton/Box/PCS)
<QuantityInput
  label="Indomie Goreng"
  prices={{ karton: 125000, box: 25000, pcs: 3500 }}
  value={qty}
  onChange={setQty}
  maxKarton={100}
  maxBox={50}
  maxPcs={200}
/>

// Search Input
<SearchInput
  placeholder="Cari outlet..."
  value={query}
  onChangeText={setQuery}
  onClear={clearQuery}
  recentSearches={['Toko A', 'Toko B']}
/>

// Select/Dropdown
<Select
  label="Metode Pembayaran"
  value={paymentMethod}
  onChange={setPaymentMethod}
  options={[
    { value: 'cash', label: 'TUNAI' },
    { value: 'kredit', label: 'KREDIT' },
  ]}
/>
```

---

## 📱 Screen Designs

### 1. Login Screen

```
┌─────────────────────────────────────┐
│                                     │
│        📦 SFA Mobile                │
│     Sales Force Automation          │
│                                     │
│  ┌─────────────────────────────┐   │
│  │ Email                       │   │
│  ├─────────────────────────────┤   │
│  │ Password                    │   │
│  ├─────────────────────────────┤   │
│  │                    [👁]     │   │
│  └─────────────────────────────┘   │
│                                     │
│        [       MASUK       ]        │
│                                     │
│  Demo Accounts:                     │
│  budi@sfa.com / budi123             │
│  andi@sfa.com / andi123             │
│                                     │
└─────────────────────────────────────┘
```

**States:**
- Empty: Placeholder text visible
- Focused: Border primary, label floats up
- Error: Red border, error text below
- Loading: Button disabled, spinner inside
- Success: Green checkmark, navigate to dashboard

---

### 2. Dashboard Screen

```
┌─────────────────────────────────────┐
│ Halo, Budi                    🐛 🚪 │
│ Unilever • Jakarta Timur            │
├─────────────────────────────────────┤
│ 🔴 8/15  ● 2        🔄              │
│ ████████████░░░░░░░░  53%           │
├─────────────────────────────────────┤
│ 📋 Call Plan (15)    📍 Total (23)  │
│ 8/15 done                         ▼ │
├─────────────────────────────────────┤
│ 🔍 Cari outlet...                   │
├─────────────────────────────────────┤
│ ● ROUTE  Toko Sumber Rezeki         │
│    OUT-JKT-001 • Jl. Raya Bekasi    │
│    📍 10:30  [Order]                │
├─────────────────────────────────────┤
│ ○ NON-ROUTE Toko Maju Jaya          │
│    OUT-JKT-002 • Jl. Ahmad Yani     │
│    📍 11:15 [Order]                 │
├─────────────────────────────────────┤
│ ○ NON-ROUTE Toko Berkah             │
│    OUT-JKT-003 • Jl. Cut Meutia     │
│    📍 14:00 [Order]                 │
└─────────────────────────────────────┘
```

**Key Elements:**
- Header: User name, principal, territory
- Sync indicator: Pending orders/visits, sync status
- Progress bar: Call plan completion
- Search bar: Real-time filtering
- Outlet cards: Color-coded badges (Route=black, Non-route=red)
- Quick actions: Order button per outlet

**States:**
- Empty: "Belum ada outlet di wilayah Anda"
- Loading: Skeleton cards
- Offline: "Mode offline - data terakhir sync: 10:30"
- Syncing: Spinner on sync button

---

### 3. Input Order Screen

```
┌─────────────────────────────────────┐
│ ←  Toko Sumber Rezeki    ● ROUTE    │
│ OUT-JKT-001                         │
├─────────────────────────────────────┤
│ 📍 Lokasi Sales: -6.234567, 106.976 │
│ 📍 Lokasi Customer: -6.234567, 106.9│
├─────────────────────────────────────┤
│ Pembayaran:  [TUNAI]  [KREDIT]      │
├─────────────────────────────────────┤
│ 🔍 Cari produk...                   │
├─────────────────────────────────────┤
│ Indomie Goreng              +  2  0 │
│ Karton: 125.000  Box: 25.000        │
│ ──────────────────────────────────  │
│ Sariwangi Teh Celup         +  1  0 │
│ Karton: 90.000   Box: 18.000        │
│ ──────────────────────────────────  │
│                                     │
│ TOTAL: Rp 340.000         [SIMPAN]  │
└─────────────────────────────────────┘
```

**Product Modal:**
```
┌─────────────────────────────────────┐
│ Indomie Goreng                 ✕    │
├─────────────────────────────────────┤
│ Karton  Rp 125.000  [−]  2  [+]     │
│ Box     Rp 25.000   [−]  0  [+]     │
│ Pcs     Rp 3.500    [−]  10 [+]     │
├─────────────────────────────────────┤
│ Subtotal: Rp 275.000                │
├─────────────────────────────────────┤
│         [  TAMBAHKAN  ]             │
└─────────────────────────────────────┘
```

**States:**
- Empty: "Tambah produk pertama"
- GPS loading: Spinner on location
- GPS failed: "GPS tidak tersedia. Pastikan GPS aktif."
- Validation: "Minimal 1 produk harus ditambahkan"
- Success: Toast "Order tersimpan", navigate back

---

### 4. Visit No Order Screen

```
┌─────────────────────────────────────┐
│ ←  Toko Berkah          🔴 NON-ROUTE│
│ OUT-JKT-003                         │
├─────────────────────────────────────┤
│ 📍 Lokasi Sales: -6.267890, 106.823 │
├─────────────────────────────────────┤
│ 📷 Foto Kunjungan (Wajib)           │
│ ┌─────────────────────────────┐     │
│ │                             │     │
│ │      📷  Ambil Foto         │     │
│ │      📁 Pilih dari Galeri   │     │
│ │                             │     │
│ └─────────────────────────────┘     │
│                                     │
├─────────────────────────────────────┤
│ Alasan Tidak Order (Wajib)          │
│ ┌─────────────────────────────────┐ │
│ │ Stok masih banyak          ☐    │ │
│ │ Harga terlalu mahal          ☐    │ │
│ │ Outlet tutup                 ☐    │ │
│ │ Pemilik tidak ada            ☐    │ │
│ │ Produk tidak sesuai          ☐    │ │
│ │ Kompetitor harga lebih murah ☐    │ │
│ │ Lainnya                      ☐    │ │
│ └─────────────────────────────────┘ │
│                                     │
│ Alasan lain:                        │
│ ┌─────────────────────────────────┐ │
│ │                                 │ │
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│           [  SIMPAN KUNJUNGAN  ]    │
└─────────────────────────────────────┘
```

**States:**
- Camera permission denied: Alert with settings link
- Photo preview: Full-screen preview with retake/remove
- Validation: "Foto wajib diambil" / "Alasan wajib diisi"
- GPS loading: "Mengambil lokasi..."
- Success: Toast "Kunjungan tersimpan", navigate back

---

### 5. Dashboard - Admin (Desktop)

```
┌─────────────────────────────────────────────────────────────┐
│ SFA Admin                    👤 Super Admin    🔔 👤 ▼       │
├─────────────────────────────────────────────────────────────┤
│ Dashboard  Sales  Outlets  Call Plan  Products  Reports  📤 │
├─────────────────────────────────────────────────────────────┤
│ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐            │
│ │Order    │ │Visit    │ │Sales    │ │Total    │            │
│ │Hari Ini │ │Hari Ini │ │Aktif    │ │Nilai    │            │
│ │   23    │ │   45    │ │ 8 / 12  │ │ Rp 1.2B │            │
│ └─────────┘ └─────────┘ └─────────┘ └─────────┘            │
├─────────────────────────────────────────────────────────────┤
│ Top Sales                    │ Order per Wilayah             │
│ ┌────────────────────────┐   │ ┌────────────────────────┐   │
│ │ 1. Budi - Rp 450M      │   │ │ Jakarta Timur  │ 12    │   │
│ │ 2. Andi - Rp 380M      │   │ │ Jakarta Selatan│ 8     │   │
│ │ 3. Siti - Rp 320M      │   │ │ Bandung        │ 3     │   │
│ └────────────────────────┘   │ └────────────────────────┘   │
├─────────────────────────────────────────────────────────────┤
│ Order Terbaru                              [Export ▼]       │
│ ┌─────┬──────────┬────────────┬───────┬────────┬───────┬──┐│
│ │Faktur│Sales    │Outlet      │Waktu  │Tipe    │Total  │📍││
│ │SA001│Budi     │Toko A      │10:30  │● ROUTE │2.5M   │📍││
│ │SA002│Andi     │Toko B      │11:15  │🔴 NON  │1.5M   │📍││
│ └─────┴──────────┴────────────┴───────┴────────┴───────┴──┘│
└─────────────────────────────────────────────────────────────┘
```

---

## 🔄 Navigation Flow

```
App Launch
    │
    ├─ Not Authenticated ──→ Login Screen
    │                           │
    │                           ├─ Success → Dashboard
    │                           │
    │                           └─ Error → Show Error Modal
    │
    └─ Authenticated ──→ Dashboard (Tab Bar)
                              │
                              ├─ Dashboard (Home)
                              │   ├─ Outlet List
                              │   │   ├─ Tap → InputOrderScreen
                              │   │   └─ Long Press → VisitNoOrderScreen
                              │   └─ Pull to Refresh → Sync
                              │
                              ├─ Orders (Tab)
                              │   └─ Order List → Detail
                              │
                              ├─ Visits (Tab)
                              │   └─ Visit List → Detail + Photo
                              │
                              └─ Profile (Tab)
                                  ├─ Profile Info
                                  ├─ Sync Status
                                  └─ Logout
```

---

## 🎯 Interaction Patterns

### Touch Targets
- Minimum 44x44pt (iOS) / 48x48dp (Android)
- 8px spacing between interactive elements

### Feedback
- **Press**: Scale 0.98, opacity 0.8
- **Long Press**: Haptic feedback + context menu
- **Pull to Refresh**: Standard platform behavior
- **Swipe Actions**: Left (Delete/Archive), Right (Edit/View)

### Loading States
- **Skeleton**: For list content (3-5 items)
- **Spinner**: For actions < 2s
- **Progress Bar**: For sync/upload (>2s)
- **Skeleton + Shimmer**: For initial load

### Error Handling
- **Inline**: Red text below field
- **Toast**: Non-blocking, auto-dismiss 3-4s
- **Modal**: Critical errors, requires action
- **Inline + Toast**: Field error + summary toast

---

## ♿ Accessibility

### Color Contrast
- All text: ≥ 4.5:1 (AA)
- Large text: ≥ 3:1 (AA)
- UI elements: ≥ 3:1 (AA)

### Screen Reader
- Semantic labels on all interactive elements
- Descriptive alt text for images
- Live regions for dynamic content (sync status, errors)
- Heading hierarchy (h1 → h2 → h3)

### Touch
- Minimum 44x44pt touch targets
- No gesture-only actions (always alternative)
- Sufficient spacing between targets

---

## 📱 Platform Specifics

### iOS
- Native back swipe gesture
- SF Pro font
- Native modal presentations
- Haptic feedback on actions

### Android
- Material Design 3 components
- Back button handling
- Ripple effects on touch
- System back gesture support

---

## 📐 Responsive Breakpoints

```
Mobile:     320px - 767px   (Portrait)
Tablet:     768px - 1023px  (Portrait/Landscape)
Desktop:    1024px+         (Admin only)
```

---

## 🎨 Dark Mode Support

```css
@media (prefers-color-scheme: dark) {
  --color-gray-50:  #1A1A1A;
  --color-gray-100: #2A2A2A;
  --color-gray-200: #3A3A3A;
  --color-gray-300: #555555;
  --color-gray-400: #777777;
  --color-gray-500: #999999;
  --color-gray-600: #BBBBBB;
  --color-gray-700: #DDDDDD;
  --color-gray-800: #EEEEEE;
  --color-gray-900: #FFFFFF;
  
  --color-white:    #1A1A1A;
  --color-black:    #FFFFFF;
  
  --shadow-sm:  0 1px 2px rgba(0,0,0,0.3);
  --shadow-md:  0 2px 8px rgba(0,0,0,0.4);
  --shadow-lg:  0 4px 16px rgba(0,0,0,0.5);
}
```

---

## 📋 Component Checklist

- [ ] Button (primary, secondary, outline, destructive, ghost)
- [ ] Input (text, password, email, number, search)
- [ ] Select/Dropdown
- [ ] Checkbox / Radio / Switch
- [ ] Date/Time Picker
- [ ] File/Image Picker (camera + gallery)
- [ ] Card (standard, list item, media)
- [ ] Badge (status, count, category)
- [ ] Avatar (user, outlet, product)
- [ ] Modal / Bottom Sheet / Dialog
- [ ] Toast / Snackbar
- [ ] Loading (spinner, dots, pulse, bars, skeleton)
- [ ] Progress Bar / Circular Progress
- [ ] Pagination / Infinite Scroll
- [ ] Pull to Refresh
- [ ] Swipe Actions
- [ ] Tab Bar / Segmented Control
- [ ] Navigation Header / Tab Bar
- [ ] Search Bar
- [ ] Empty State / Error State
- [ ] Onboarding / Tutorial
- [ ] Permission Requests

---

## 📦 Assets Needed

```
assets/
├── icons/
│   ├── tab-home.png
│   ├── tab-orders.png
│   ├── tab-visits.png
│   ├── tab-profile.png
│   ├── icon-search.png
│   ├── icon-camera.png
│   ├── icon-gps.png
│   ├── icon-sync.png
│   ├── icon-photo.png
│   ├── icon-map.png
│   ├── icon-calendar.png
│   ├── icon-filter.png
│   └── icon-settings.png
├── illustrations/
│   ├── empty-state.png
│   ├── offline-state.png
│   ├── error-state.png
│   └── success-state.png
├── logos/
│   ├── logo-primary.png
│   ├── logo-secondary.png
│   └── logo-mark.png
└── photos/
    ├── placeholder-outlet.jpg
    ├── placeholder-product.jpg
    └── placeholder-avatar.jpg
```

---

## ✅ Implementation Checklist

- [ ] Design system tokens (colors, spacing, typography)
- [ ] Base components (Button, Input, Card, Badge, Modal)
- [ ] Form components (Input, Select, Checkbox, QuantityInput)
- [ ] Layout components (Card, List, Grid, Section)
- [ ] Feedback components (Toast, Modal, Loading, RetryButton)
- [ ] Navigation (Stack, Tabs, Headers)
- [ ] Screens (Login, Dashboard, InputOrder, VisitNoOrder)
- [ ] Admin Dashboard (14 pages)
- [ ] Dark mode support
- [ ] Accessibility audit
- [ ] Platform testing (iOS/Android)
- [ ] Performance profiling
- [ ] Design system documentation

---

This design specification provides everything needed to implement a production-ready SFA mobile application with professional UI/UX that matches or exceeds the ESKAMOBILE reference while using modern React Native patterns.