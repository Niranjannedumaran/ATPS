import React, { useEffect, useState } from 'react';
import { ToastProvider } from '@/context/ToastContext';
import { CrmProvider, useCrm } from '@/context/CrmContext';
import { AppShell } from '@/components/layout/AppShell';
import { PrintOverlays } from '@/components/print/PrintModal';
import { CustomerPortalPage } from '@/pages/CustomerPortalPage';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { CustomerDetailPage } from '@/pages/CustomerDetailPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { RatesPage } from '@/pages/RatesPage';
import { EstimatesPage } from '@/pages/EstimatesPage';
import { BillingPage } from '@/pages/BillingPage';
import { InvoicesPage } from '@/pages/InvoicesPage';
import { ReceiptsPage } from '@/pages/ReceiptsPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { AdminsPage } from '@/pages/AdminsPage';
import { ExpensesPage } from '@/pages/ExpensesPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { AuditLogsPage } from '@/pages/AuditLogsPage';
import { SettingsPage } from '@/pages/SettingsPage';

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
        <AppShell>{renderPage()}</AppShell>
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
