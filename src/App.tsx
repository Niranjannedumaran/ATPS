import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ToastProvider } from '@/context/ToastContext';
import { CrmProvider, useCrm } from '@/context/CrmContext';
import { AppShell } from '@/components/layout/AppShell';
import { PrintOverlays } from '@/components/print/PrintModal';
import { CustomerPortalPage } from '@/pages/CustomerPortalPage';
import { LoginPage } from '@/pages/LoginPage';

// Route-level code splitting keeps the first paint (login / dashboard shell) fast.
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const CustomersPage = lazy(() =>
  import('@/pages/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const CustomerDetailPage = lazy(() =>
  import('@/pages/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage }))
);
const ProductsPage = lazy(() =>
  import('@/pages/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const RatesPage = lazy(() => import('@/pages/RatesPage').then((m) => ({ default: m.RatesPage })));
const EstimatesPage = lazy(() =>
  import('@/pages/EstimatesPage').then((m) => ({ default: m.EstimatesPage }))
);
const BillingPage = lazy(() =>
  import('@/pages/BillingPage').then((m) => ({ default: m.BillingPage }))
);
const InvoicesPage = lazy(() =>
  import('@/pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage }))
);
const ReceiptsPage = lazy(() =>
  import('@/pages/ReceiptsPage').then((m) => ({ default: m.ReceiptsPage }))
);
const InventoryPage = lazy(() =>
  import('@/pages/InventoryPage').then((m) => ({ default: m.InventoryPage }))
);
const AdminsPage = lazy(() =>
  import('@/pages/AdminsPage').then((m) => ({ default: m.AdminsPage }))
);
const ExpensesPage = lazy(() =>
  import('@/pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage }))
);
const ReportsPage = lazy(() =>
  import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const YearlyAuditPage = lazy(() =>
  import('@/pages/YearlyAuditPage').then((m) => ({ default: m.YearlyAuditPage }))
);
const AuditLogsPage = lazy(() =>
  import('@/pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

const PageRouter: React.FC = () => {
  const { activePage, loading, isAuthenticated, printInvoiceId, printReceiptId } = useCrm();
  const hasPrintOverlay = Boolean(printInvoiceId || printReceiptId);
  const [portalToken, setPortalToken] = useState<string | null>(() => {
    const match = window.location.hash.match(/^#\/portal\/(.+)$/);
    return match ? decodeURIComponent(match[1]) : null;
  });

  useEffect(() => {
    const onHashChange = () => {
      const match = window.location.hash.match(/^#\/portal\/(.+)$/);
      setPortalToken(match ? decodeURIComponent(match[1]) : null);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink-secondary text-sm">
        Loading APTS Jewellers CRM...
      </div>
    );
  }

  // Public standalone PDF view for customers scanning QR (NO login, NO dashboard)
  if (portalToken) {
    return (
      <CustomerPortalPage
        token={portalToken}
        onExit={() => {
          window.location.hash = '';
          setPortalToken(null);
        }}
      />
    );
  }

  // Require Admin ID & Password login for CRM access
  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'customers':
        return <CustomersPage />;
      case 'customer-detail':
        return <CustomerDetailPage />;
      case 'products':
        return <ProductsPage />;
      case 'rates':
        return <RatesPage />;
      case 'estimates':
        return <EstimatesPage />;
      case 'billing':
        return <BillingPage />;
      case 'invoices':
        return <InvoicesPage />;
      case 'receipts':
        return <ReceiptsPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'admins':
        return <AdminsPage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'reports':
        return <ReportsPage />;
      case 'yearly-audit':
        return <YearlyAuditPage />;
      case 'audit':
        return <AuditLogsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <div className={hasPrintOverlay ? 'no-print' : undefined}>
        <AppShell>
          <Suspense
            fallback={
              <div className="py-20 text-center text-sm text-ink-secondary" role="status">
                Loading page...
              </div>
            }
          >
            {renderPage()}
          </Suspense>
        </AppShell>
      </div>
      <PrintOverlays />
    </>
  );
};

export function App() {
  return (
    <ToastProvider>
      <CrmProvider>
        <PageRouter />
      </CrmProvider>
    </ToastProvider>
  );
}

export default App;
