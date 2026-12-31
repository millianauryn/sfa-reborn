import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { usePagePermissions } from './hooks/usePermissions'
import { Icon } from './components/Icon'
import { useAuthStore, hasSessionFlag, clearSessionFlag } from './stores/auth'
import { api } from './api'
import type { AuthUser } from './types'
import Login from './pages/Login'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import UsersRBAC from './pages/UsersRBAC'
import AuditLogs from './pages/AuditLogs'
import SalesPage from './pages/SalesPage'
import ProductsPage from './pages/ProductsPage'
import PrincipalsPage from './pages/PrincipalsPage'
import TerritoriesPage from './pages/TerritoriesPage'
import PembagianJalurPage from './pages/PembagianJalurPage'
import AnalyticsLayout from './pages/AnalyticsLayout'
import SalesReports from './pages/SalesReports'
import TerritoryReports from './pages/TerritoryReports'
import ExportCenter from './pages/ExportCenter'
import LiveTrackingMap from './pages/LiveTrackingMap'
import VisitsMap from './pages/VisitsMap'
import OutletsPage from './pages/OutletsPage'
import PaymentsPage from './pages/PaymentsPage'
import ApprovalsPage from './pages/ApprovalsPage'
import ReturnsPage from './pages/ReturnsPage'
import CallPlanPage from './pages/CallPlanPage'
import ReportsP1Page from './pages/ReportsP1Page'
import InvoiceVerificationsPage from './pages/InvoiceVerificationsPage'
import TradePromoPage from './pages/TradePromoPage'
import ScorecardPage from './pages/ScorecardPage'
import ArAgingPage from './pages/ArAgingPage'
import TargetsPage from './pages/TargetsPage'
import CoverageMapPage from './pages/CoverageMapPage'
import ReportBuilderPage from './pages/ReportBuilderPage'

function Splash() {
  return (
    <div className="min-h-screen bg-map-ground flex flex-col items-center justify-center gap-3">
      <span className="w-12 h-12 rounded-md bg-obsidian-charcoal flex items-center justify-center animate-pulse">
        <Icon name="deployed_code" size={22} className="text-electric-lime" />
      </span>
      <p className="font-body text-body-md text-light-on-surface-variant">Memuat sesi…</p>
    </div>
  )
}

export default function App() {
  const { isAuthenticated, user, login } = useAuthStore()
  const [restoring, setRestoring] = useState(hasSessionFlag())
  const location = useLocation()
  const { canAccess } = usePagePermissions()

  // Restore the session on boot: the cookie is HttpOnly, so we ask the backend who we are.
  useEffect(() => {
    if (!restoring) return
    api.get<{ user: AuthUser }>('/api/auth/me')
      .then((res) => login(res.user))
      .catch(() => clearSessionFlag())
      .finally(() => setRestoring(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (restoring) return <Splash />

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  // Halaman yang izinnya "Tidak ada" untuk jabatan akun ini tidak bisa dibuka
  // dari URL langsung; dashboard selalu boleh (hindari loop redirect).
  if (location.pathname !== '/dashboard' && !canAccess(location.pathname)) {
    return <Navigate to="/dashboard" replace />
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/sales-reports" element={<Navigate to="/analytics/sales-reports" replace />} />
        <Route path="/territory-reports" element={<Navigate to="/analytics/territory-reports" replace />} />
        <Route path="/export-center" element={<Navigate to="/analytics/export-center" replace />} />
        <Route element={<AnalyticsLayout />}>
          <Route path="/analytics" element={<Navigate to="/analytics/sales-reports" replace />} />
          <Route path="/analytics/sales-reports" element={<SalesReports />} />
          <Route path="/analytics/scorecard" element={<ScorecardPage />} />
          <Route path="/analytics/report-builder" element={<ReportBuilderPage />} />
          <Route path="/analytics/reports-p1" element={<ReportsP1Page />} />
          <Route path="/analytics/territory-reports" element={<TerritoryReports />} />
          <Route path="/analytics/export-center" element={<ExportCenter />} />
        </Route>
        <Route
          path="/users-rbac"
          element={user?.role === 'superadmin' ? <UsersRBAC /> : <Navigate to="/dashboard" replace />}
        />
        <Route
          path="/audit-logs"
          element={user?.role === 'superadmin' ? <AuditLogs /> : <Navigate to="/dashboard" replace />}
        />
        <Route path="/sales" element={<SalesPage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/principals" element={<PrincipalsPage />} />
        <Route path="/territories" element={<TerritoriesPage />} />
        <Route path="/pembagian-jalur" element={<PembagianJalurPage />} />
        {/* Pending-domain pages: design exists, backend data does not (yet). */}
        <Route path="/live-map" element={<LiveTrackingMap />} />
        <Route path="/visits" element={<VisitsMap />} />
        <Route path="/call-plan" element={<CallPlanPage />} />
        <Route path="/approvals" element={<ApprovalsPage />} />
        <Route path="/returns" element={<ReturnsPage />} />
        <Route path="/outlet-stocks" element={<Navigate to="/dashboard" replace />} />
        <Route path="/location-stocks" element={<Navigate to="/dashboard" replace />} />
        <Route path="/reports-p1" element={<Navigate to="/analytics/reports-p1" replace />} />
        <Route path="/invoice-verifications" element={<InvoiceVerificationsPage />} />
        <Route path="/trade-promo" element={<TradePromoPage />} />
        <Route path="/outlets" element={<OutletsPage />} />
        <Route path="/scorecard" element={<Navigate to="/analytics/scorecard" replace />} />
        <Route path="/ar-aging" element={<ArAgingPage />} />
        <Route path="/targets" element={<TargetsPage />} />
        {/* Radius Geofence merged into Territories (Master Data). */}
        <Route path="/radius-settings" element={<Navigate to="/territories" replace />} />
        <Route path="/coverage-map" element={<CoverageMapPage />} />
        <Route path="/report-builder" element={<Navigate to="/analytics/report-builder" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  )
}
