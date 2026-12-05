import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { SalesPage } from './pages/SalesPage';
import { OutletsPage } from './pages/OutletsPage';
import { CallPlanPage } from './pages/CallPlanPage';
import { ProductsPage } from './pages/ProductsPage';
import { PrincipalsPage } from './pages/PrincipalsPage';
import { TerritoriesPage } from './pages/TerritoriesPage';
import { OrdersPage } from './pages/OrdersPage';
import { VisitsPage } from './pages/VisitsPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { ExportCenterPage } from './pages/ExportCenterPage';
import { ProtectedRoute } from './components/ProtectedRoute';

function App() {
  const { isAuthenticated, checkAuth } = useAuthStore();

  React.useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="sales" element={<SalesPage />} />
        <Route path="outlets" element={<OutletsPage />} />
        <Route path="call-plan" element={<CallPlanPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="principals" element={<PrincipalsPage />} />
        <Route path="territories" element={<TerritoriesPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="visits" element={<VisitsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="export" element={<ExportCenterPage />} />
      </Route>
    </Routes>
  );
}

export default App;