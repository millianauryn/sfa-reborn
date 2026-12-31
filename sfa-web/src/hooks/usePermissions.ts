import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';

export type PageLevel = 'full' | 'read' | 'none';
export type PagePermissions = Record<string, Record<string, PageLevel>>;

// Page access per jabatan, assigned from the dropdown matrix on Users & RBAC.
// While loading (or when the fetch fails) everything stays accessible so a
// network hiccup can never lock a signed-in user out of the web app.
export function usePagePermissions() {
  const role = useAuthStore((s) => s.user?.role);
  const { data } = useQuery<{ permissions: PagePermissions }>({
    queryKey: ['page-permissions'],
    queryFn: () => api.get('/api/permissions'),
    staleTime: 60_000,
    retry: false,
  });
  const levelFor = (path: string): PageLevel => {
    if (!role || role === 'superadmin') return 'full';
    let key = path.replace(/^\//, '');
    // Analytics module: all sub-pages share the single 'analytics' permission.
    if (key.startsWith('analytics/')) key = 'analytics';
    return data?.permissions?.[role]?.[key] ?? 'full';
  };
  const canAccess = (path: string) => path === '/dashboard' || levelFor(path) !== 'none';
  return { permissions: data?.permissions, levelFor, canAccess };
}
