import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DabewalaLoadingScreen } from './DabewalaLoadingScreen';
import { InitialPasswordChangeModal } from '../customer/InitialPasswordChangeModal';

export const ProtectedRoute = ({ children, allowedRoles = [] }) => {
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

  // Role check (SUPER_ADMIN has access to all roles)
  if (user.role !== 'SUPER_ADMIN' && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    if (user.role === 'CUSTOMER') return <Navigate to="/customer/dashboard" replace />;
    if (user.role === 'STAFF') return <Navigate to="/staff/dashboard" replace />;
    return <Navigate to="/" replace />;
  }

  // Non-bypassable mandatory password change overlay across all roles & protected routes
  if (requiresPasswordChange) {
    return (
      <div className="min-h-screen bg-[#FAF6ED]">
        <InitialPasswordChangeModal isOpen />
      </div>
    );
  }

  return children;
};
