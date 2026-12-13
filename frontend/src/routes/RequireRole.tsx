import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import type { Role } from '../types';
import { dashboardPath } from '../utils';

/** Membatasi akses route berdasarkan role. Tanpa login -> ke halaman login dengan role yang diminta. */
export default function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const user = useAppStore((s) => s.user);
  const location = useLocation();

  if (!user) {
    return <Navigate to={`/login?role=${role}`} replace state={{ from: location.pathname }} />;
  }
  if (user.role !== role) {
    return <Navigate to={dashboardPath(user.role)} replace />;
  }
  return <>{children}</>;
}
