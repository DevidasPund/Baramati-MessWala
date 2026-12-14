import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DabewalaLoadingScreen } from './DabewalaLoadingScreen';
import { InitialPasswordChangeModal } from '../customer/InitialPasswordChangeModal';

export const ProtectedRoute = ({ children, allowedRoles = [], allowPasswordChangePage = false }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <DabewalaLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const requiresPasswordChange = Boolean(
    user.mustChangePassword || user.customer?.mustChangePassword
  );

  // Redirect any protected navigation to /change-password until the password is changed
  if (requiresPasswordChange && !allowPasswordChangePage && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" state={{ from: location }} replace />;
  }

  if (allowPasswordChangePage) {
    if (!requiresPasswordChange) {
      if (['SUPER_ADMIN', 'ADMIN'].includes(user.role)) return <Navigate to="/admin/dashboard" replace />;
      if (user.role === 'STAFF') return <Navigate to="/staff/dashboard" replace />;
      return <Navigate to="/customer/dashboard" replace />;
    }
    return (
      <div className="min-h-screen bg-[#FAF6ED]">
        <InitialPasswordChangeModal isOpen />
      </div>
    );
  }

  // Role check (SUPER_ADMIN has access to all roles)
  if (user.role !== 'SUPER_ADMIN' && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    if (user.role === 'CUSTOMER') return <Navigate to="/customer/dashboard" replace />;
    if (user.role === 'STAFF') return <Navigate to="/staff/dashboard" replace />;
    return <Navigate to="/" replace />;
  }

  return children;
};
