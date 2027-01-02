import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import toast, { Toaster, useToasterStore } from 'react-hot-toast';
import { initNativeMobileBridge } from './utils/nativeApp';
import { ensureServerAwake, triggerBackgroundWakeup } from './services/api';

// Layouts & Guards (Eager for instant shell paint)
import { Navbar } from './components/public/Navbar';
import { Footer } from './components/public/Footer';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerLayout } from './layouts/CustomerLayout';
import { StaffLayout } from './layouts/StaffLayout';
import { ChunkErrorBoundary } from './components/common/ChunkErrorBoundary';
import { SessionExpiredModal } from './components/common/SessionExpiredModal';
import { PwaUpdateBanner } from './components/common/PwaUpdateBanner';
import { PwaInstallBanner } from './components/common/PwaInstallBanner';
import { useAuth } from './context/AuthContext';
import { useLanguage } from './context/LanguageContext';

const QuickEntryLayoutWrapper = () => {
  const { user } = useAuth();
  return user?.role === 'STAFF' ? <StaffLayout /> : <AdminLayout />;
};

// Public Pages (Lazy)
const HomePage = lazy(() => import('./pages/public/HomePage').then((m) => ({ default: m.HomePage })));
const AboutPage = lazy(() => import('./pages/public/AboutPage').then((m) => ({ default: m.AboutPage })));
const MenuPage = lazy(() => import('./pages/public/MenuPage').then((m) => ({ default: m.MenuPage })));
const PublicPlansPage = lazy(() => import('./pages/public/SubscriptionPlansPage').then((m) => ({ default: m.SubscriptionPlansPage })));
const ContactPage = lazy(() => import('./pages/public/ContactPage').then((m) => ({ default: m.ContactPage })));
const LoginPage = lazy(() => import('./pages/public/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/public/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => import('./pages/public/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const DownloadAppPage = lazy(() => import('./pages/public/DownloadAppPage').then((m) => ({ default: m.DownloadAppPage })));
const PrivacyPolicyPage = lazy(() => import('./pages/public/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })));
const TermsPage = lazy(() => import('./pages/public/TermsPage').then((m) => ({ default: m.TermsPage })));

// Admin Pages (Lazy - Heavy analytics, tables & scanners loaded on demand)
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const CustomersPage = lazy(() => import('./pages/admin/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const CustomerDetailsPage = lazy(() => import('./pages/admin/CustomerDetailsPage').then((m) => ({ default: m.CustomerDetailsPage })));
const CustomerVerificationPage = lazy(() => import('./pages/admin/CustomerVerificationPage').then((m) => ({ default: m.CustomerVerificationPage })));
const DabbaManagementPage = lazy(() => import('./pages/admin/DabbaManagementPage').then((m) => ({ default: m.DabbaManagementPage })));
const PaymentManagementPage = lazy(() => import('./pages/admin/PaymentManagementPage').then((m) => ({ default: m.PaymentManagementPage })));
const AdminPlansPage = lazy(() => import('./pages/admin/SubscriptionPlansPage').then((m) => ({ default: m.SubscriptionPlansPage })));
const SubscriptionsPage = lazy(() => import('./pages/admin/SubscriptionsPage').then((m) => ({ default: m.SubscriptionsPage })));
const AttendancePage = lazy(() => import('./pages/admin/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const AdminQrScannerPage = lazy(() => import('./pages/admin/AdminQrScannerPage').then((m) => ({ default: m.AdminQrScannerPage })));
const QuickEntryPage = lazy(() => import('./pages/admin/QuickEntryPage').then((m) => ({ default: m.QuickEntryPage })));
const FoodMenuPage = lazy(() => import('./pages/admin/FoodMenuPage').then((m) => ({ default: m.FoodMenuPage })));
const ExtraMealsPage = lazy(() => import('./pages/admin/ExtraMealsPage').then((m) => ({ default: m.ExtraMealsPage })));
const BillingInvoicesPage = lazy(() => import('./pages/admin/BillingInvoicesPage').then((m) => ({ default: m.BillingInvoicesPage })));
const PaymentsPage = lazy(() => import('./pages/admin/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const NotificationsPage = lazy(() => import('./pages/admin/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const FeedbackComplaintsPage = lazy(() => import('./pages/admin/FeedbackComplaintsPage').then((m) => ({ default: m.FeedbackComplaintsPage })));
const StaffManagementPage = lazy(() => import('./pages/admin/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage })));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })));

// Staff Pages (Lazy)
const StaffDashboardPage = lazy(() => import('./pages/staff/StaffDashboardPage').then((m) => ({ default: m.StaffDashboardPage })));
const StaffQrScannerPage = lazy(() => import('./pages/staff/StaffQrScannerPage').then((m) => ({ default: m.StaffQrScannerPage })));
const StaffAttendancePage = lazy(() => import('./pages/staff/StaffAttendancePage').then((m) => ({ default: m.StaffAttendancePage })));
const StaffCustomerSearchPage = lazy(() => import('./pages/staff/StaffCustomerSearchPage').then((m) => ({ default: m.StaffCustomerSearchPage })));

// Customer Pages (Lazy - Fast, lightweight bundle on budget Android phones)
const CustomerDashboardPage = lazy(() => import('./pages/customer/CustomerDashboardPage').then((m) => ({ default: m.CustomerDashboardPage })));
const CustomerQrCodePage = lazy(() => import('./pages/customer/CustomerQrCodePage').then((m) => ({ default: m.CustomerQrCodePage })));
const CustomerScanMessQrPage = lazy(() => import('./pages/customer/CustomerScanMessQrPage').then((m) => ({ default: m.CustomerScanMessQrPage })));
const CustomerAttendancePage = lazy(() => import('./pages/customer/CustomerAttendancePage').then((m) => ({ default: m.CustomerAttendancePage })));
const CustomerBillsPage = lazy(() => import('./pages/customer/CustomerBillsPage').then((m) => ({ default: m.CustomerBillsPage })));
const CustomerExtraMealsPage = lazy(() => import('./pages/customer/CustomerExtraMealsPage').then((m) => ({ default: m.CustomerExtraMealsPage })));
const CustomerFeedbackPage = lazy(() => import('./pages/customer/CustomerFeedbackPage').then((m) => ({ default: m.CustomerFeedbackPage })));
const CustomerProfilePage = lazy(() => import('./pages/customer/CustomerProfilePage').then((m) => ({ default: m.CustomerProfilePage })));
const CustomerSecurityPage = lazy(() => import('./pages/customer/CustomerSecurityPage').then((m) => ({ default: m.CustomerSecurityPage })));
const CustomerSubscriptionPage = lazy(() => import('./pages/customer/CustomerSubscriptionPage').then((m) => ({ default: m.CustomerSubscriptionPage })));
const CustomerMenuPage = lazy(() => import('./pages/customer/CustomerMenuPage').then((m) => ({ default: m.CustomerMenuPage })));
const CustomerNotificationsPage = lazy(() => import('./pages/customer/CustomerNotificationsPage').then((m) => ({ default: m.CustomerNotificationsPage })));

// Lightweight Loading Fallback Spinner
const PageLoadingFallback = () => {
  const { isMarathi } = useLanguage();
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-6 space-y-3">
      <div className="w-8 h-8 border-3 border-[#205D48] border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-bold text-stone-500">
        {isMarathi ? 'माहिती लोड होत आहे...' : 'Loading page...'}
      </span>
    </div>
  );
};

// Layout wrapper for public website with Navbar & Footer
const PublicLayout = ({ children }) => (
  <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
    <PwaInstallBanner />
    <Navbar />
    <main className="flex-1">{children}</main>
    <Footer />
  </div>
);

// Keep at most one active non-persistent toast at a time so alerts never stack or overlap UI controls
const SingleToastManager = () => {
  const { toasts } = useToasterStore();

  useEffect(() => {
    const visibleToasts = toasts
      .filter((t) => t.visible)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (visibleToasts.length > 1) {
      visibleToasts
        .slice(1)
        .forEach((t) => toast.dismiss(t.id));
    }
  }, [toasts]);

  return null;
};

function App() {
  useEffect(() => {
    initNativeMobileBridge();

    const handleAccessDenied = (event) => {
      const msg =
        event?.detail?.message ||
        'प्रवेश नाकारला: ही कृती करण्यासाठी आपल्याकडे अधिकार नाहीत. (Access denied.)';
      toast.error(msg, { id: 'rbac-access-denied' });
    };

    window.addEventListener('messmate:access-denied', handleAccessDenied);

    // Non-blocking backend warmup + idle LoginPage prefetch for instant response
    ensureServerAwake().catch(() => {});

    const handleFocus = () => {
      triggerBackgroundWakeup();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerBackgroundWakeup();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const prefetchTimer = window.setTimeout(() => {
      import('./pages/public/LoginPage').catch(() => {});
    }, 1200);

    return () => {
      window.removeEventListener('messmate:access-denied', handleAccessDenied);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearTimeout(prefetchTimer);
    };
  }, []);

  return (
    <>
      <SingleToastManager />
      <Toaster
        position="top-center"
        gutter={8}
        containerStyle={{ top: 72, zIndex: 9999 }}
        toastOptions={{
          duration: 3000,
          style: {
            maxWidth: '420px',
            borderRadius: '14px',
            fontSize: '13px',
            fontWeight: 600,
            padding: '10px 14px',
          },
        }}
      />
      <SessionExpiredModal />
      <PwaUpdateBanner />
      <ChunkErrorBoundary>
        <Suspense fallback={<PageLoadingFallback />}>
          <Routes>
            {/* Public Website */}
          <Route path="/" element={<PublicLayout><HomePage /></PublicLayout>} />
          <Route path="/about" element={<PublicLayout><AboutPage /></PublicLayout>} />
          <Route path="/menu" element={<PublicLayout><MenuPage /></PublicLayout>} />
          <Route path="/plans" element={<PublicLayout><PublicPlansPage /></PublicLayout>} />
          <Route path="/contact" element={<PublicLayout><ContactPage /></PublicLayout>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<PublicLayout><RegisterPage /></PublicLayout>} />
          <Route path="/forgot-password" element={<PublicLayout><ForgotPasswordPage /></PublicLayout>} />
          <Route path="/download" element={<PublicLayout><DownloadAppPage /></PublicLayout>} />
          <Route path="/privacy-policy" element={<PublicLayout><PrivacyPolicyPage /></PublicLayout>} />
          <Route path="/terms" element={<PublicLayout><TermsPage /></PublicLayout>} />
          <Route path="/reset-password" element={<PublicLayout><ForgotPasswordPage /></PublicLayout>} />
          <Route
            path="/change-password"
            element={<ProtectedRoute allowPasswordChangePage />}
          />

          {/* Quick Entry (Accessible to SUPER_ADMIN, ADMIN, STAFF with role-appropriate shell) */}
          <Route
            path="/admin/quick-entry"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'STAFF']}>
                <QuickEntryLayoutWrapper />
              </ProtectedRoute>
            }
          >
            <Route index element={<QuickEntryPage />} />
          </Route>

          {/* Admin Dashboard */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboardPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/:id" element={<CustomerDetailsPage />} />
            <Route path="customer-verification" element={<CustomerVerificationPage />} />
            <Route path="dabba-management" element={<DabbaManagementPage />} />
            <Route path="payment-management" element={<PaymentManagementPage />} />
            <Route path="plans" element={<AdminPlansPage />} />
            <Route path="subscriptions" element={<SubscriptionsPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="qr-scanner" element={<AdminQrScannerPage />} />
            <Route path="menu" element={<FoodMenuPage />} />
            <Route path="extra-meals" element={<ExtraMealsPage />} />
            <Route path="billing" element={<BillingInvoicesPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="feedback" element={<FeedbackComplaintsPage />} />
            <Route path="staff" element={<StaffManagementPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          {/* Staff Counter Terminal Portal */}
          <Route
            path="/staff"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'ADMIN', 'SUPER_ADMIN']}>
                <StaffLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/staff/dashboard" replace />} />
            <Route path="dashboard" element={<StaffDashboardPage />} />
            <Route path="qr-scanner" element={<StaffQrScannerPage />} />
            <Route path="quick-entry" element={<QuickEntryPage />} />
            <Route path="attendance" element={<StaffAttendancePage />} />
            <Route path="search" element={<StaffCustomerSearchPage />} />
          </Route>

          {/* Customer Portal */}
          <Route
            path="/customer"
            element={
              <ProtectedRoute allowedRoles={['CUSTOMER', 'SUPER_ADMIN', 'ADMIN']}>
                <CustomerLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/customer/dashboard" replace />} />
            <Route path="dashboard" element={<CustomerDashboardPage />} />
            <Route path="my-qr" element={<CustomerQrCodePage />} />
            <Route path="scan-mess" element={<CustomerScanMessQrPage />} />
            <Route path="attendance" element={<CustomerAttendancePage />} />
            <Route path="bills" element={<CustomerBillsPage />} />
            <Route path="extra-meals" element={<CustomerExtraMealsPage />} />
            <Route path="subscription" element={<CustomerSubscriptionPage />} />
            <Route path="menu" element={<CustomerMenuPage />} />
            <Route path="notifications" element={<CustomerNotificationsPage />} />
            <Route path="feedback" element={<CustomerFeedbackPage />} />
            <Route path="profile" element={<CustomerProfilePage />} />
            <Route path="security" element={<CustomerSecurityPage />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ChunkErrorBoundary>
  </>
);
}

export default App;
