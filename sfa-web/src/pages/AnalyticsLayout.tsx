import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from '../components/Icon';

// Single Analytics & Reports module: one tab bar over the existing report
// pages (their routes moved under /analytics/*; old URLs redirect here).
const TABS = [
  { to: '/analytics/sales-reports', label: 'Sales Reports', icon: 'bar_chart' },
  { to: '/analytics/scorecard', label: 'Scorecard Salesman', icon: 'leaderboard' },
  { to: '/analytics/report-builder', label: 'Report Builder', icon: 'build' },
  { to: '/analytics/reports-p1', label: 'Reports P1', icon: 'assessment' },
  { to: '/analytics/territory-reports', label: 'Territory Reports', icon: 'map' },
  { to: '/analytics/export-center', label: 'Export Center', icon: 'download' },
];

export default function AnalyticsLayout() {
  return (
    <div className="flex flex-col min-w-0">
      <nav aria-label="Analytics & Reports" className="flex flex-wrap gap-1.5 px-4 xl:px-5 pt-4">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ease-state-change ${
                isActive
                  ? 'bg-obsidian-charcoal text-on-obsidian-charcoal border-obsidian-charcoal'
                  : 'border-light-outline-variant bg-pure-white text-light-on-surface-variant hover:bg-map-ground'
              }`}
          >
            <Icon name={t.icon} size={15} />
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
