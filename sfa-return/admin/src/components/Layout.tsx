import React, { useState } from 'react';
import { Outlet, Link, useLocation, NavLink } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import {
  LayoutDashboard, Users, Store, MapPin, Package, 
  Building2, Map, ShoppingCart, ClipboardList, 
  BarChart3, Settings, LogOut, Menu, X, ChevronDown,
  Download
} from 'lucide-react';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
  { name: 'Sales', href: '/sales', icon: Users, permission: 'sales.view' },
  { name: 'Outlets', href: '/outlets', icon: Store, permission: 'outlets.view' },
  { name: 'Call Plan', href: '/call-plan', icon: MapPin, permission: 'callplan.view' },
  { name: 'Products', href: '/products', icon: Package, permission: 'products.view' },
  { name: 'Principals', href: '/principals', icon: Building2, permission: 'products.view', adminOnly: true },
  { name: 'Territories', href: '/territories', icon: Map, permission: 'sales.view', adminOnly: true },
  { name: 'Orders', href: '/orders', icon: ShoppingCart, permission: 'orders.view' },
  { name: 'Visits', href: '/visits', icon: ClipboardList, permission: 'visits.view' },
  { name: 'Reports', href: '/reports', icon: BarChart3, permission: 'reports.view' },
  { name: 'Export', href: '/export', icon: Download, permission: 'reports.export' },
  { name: 'Users', href: '/users', icon: Settings, permission: 'sales.view', adminOnly: true },
];

export function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const { user, logout, hasPermission } = useAuthStore();

  const filteredNavigation = navigation.filter(item => {
    if (item.adminOnly && user?.role !== 'super_admin') return false;
    return hasPermission(item.permission);
  });

  const handleLogout = () => {
    logout();
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile menu button */}
      <button
        className="fixed top-4 left-4 z-50 md:hidden btn btn-secondary"
        onClick={() => setMobileMenuOpen(true)}
        aria-label="Open menu"
      >
        <Menu size={24} />
      </button>

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 bg-white border-r border-gray-100 transition-all duration-300 ${
          sidebarOpen ? 'w-64' : 'w-20'
        } md:w-64 md:translate-x-0 ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        aria-label="Sidebar"
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className={`flex items-center gap-3 px-4 py-4 border-b border-gray-100 ${!sidebarOpen ? 'justify-center' : ''}`}>
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <ShoppingCart className="w-6 h-6 text-white" />
            </div>
            {sidebarOpen && (
              <span className="font-bold text-xl text-gray-800">SFA Admin</span>
            )}
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
            {filteredNavigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                className={({ isActive }) => `
                  flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                  ${isActive
                    ? 'bg-primary text-white'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }
                  ${!sidebarOpen ? 'justify-center' : ''}
                `}
                title={sidebarOpen ? undefined : item.name}
              >
                <item.icon size={20} aria-hidden="true" />
                {sidebarOpen && <span>{item.name}</span>}
              </NavLink>
            ))}
          </nav>

          {/* User menu */}
          <div className={`p-3 border-t border-gray-100 ${!sidebarOpen ? 'items-center' : ''}`}>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center text-white font-medium">
                {user?.name?.charAt(0).toUpperCase()}
              </div>
              {sidebarOpen && (
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{user?.name}</p>
                  <p className="text-xs text-gray-500 truncate capitalize">{user?.role?.replace('_', ' ')}</p>
                </div>
              )}
              <button
                onClick={handleLogout}
                className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
                aria-label="Logout"
                title={sidebarOpen ? 'Logout' : undefined}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main content */}
      <main
        className={`transition-all duration-300 min-h-screen ${
          sidebarOpen ? 'md:ml-64' : 'md:ml-20'
        }`}
      >
        {/* Top header */}
        <header className="sticky top-0 z-20 bg-white border-b border-gray-100">
          <div className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-4">
              <button
                className="md:hidden btn btn-secondary"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
              >
                {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
              <h1 className="text-xl font-bold text-gray-800">
                {filteredNavigation.find(item => item.href === location.pathname)?.name || 'Dashboard'}
              </h1>
            </div>
            <div className="flex items-center gap-4">
              <span className="hidden sm:block text-sm text-gray-500">
                {user?.role === 'super_admin' ? 'Super Admin' : 'Supervisor'}
              </span>
            </div>
          </div>
        </header>

        {/* Page content */}
        <div className="p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}