import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Inventory from "./pages/Inventory";
import Sales from "./pages/Sales";
import SalesCreate from "./pages/SalesCreate";
import SalesView from "./pages/SalesView";
import POS from "@/pages/POS";
import POSReports from "@/pages/POSReports";
import Customers from "./pages/Customers";
import Suppliers from "./pages/Suppliers";
import Purchases from "./pages/Purchases";
import PurchaseCreate from "./pages/PurchaseCreate";
import PurchaseInvoice from "./pages/PurchaseInvoice";
import Payments from "./pages/Payments";
import Accounting from "./pages/Accounting";
import Reports from "./pages/Reports";
import Approvals from "./pages/Approvals";
import Settings from "./pages/Settings";
import SalesReps from "./pages/SalesReps";
import PriceLists from "./pages/PriceLists";
import Disposal from "./pages/Disposal";
import ZATCA from "./pages/ZATCA";
import UserManagement from "./pages/UserManagement";
import StockCard from "./pages/StockCard";
import AuditLog from "./pages/AuditLog";
import ReceiptVoucher from "./pages/ReceiptVoucher";
import SupplierPayment from "./pages/SupplierPayment";
import AgingReport from "./pages/AgingReport";
import Profitability from "@/pages/Profitability";
import VatZatca from "@/pages/VatZatca";
import Reconciliation from "./pages/Reconciliation";
import ExpensesAdvanced from "./pages/ExpensesAdvanced";
import AlertsCenter from "./pages/AlertsCenter";
import WarehouseTransfer from "./pages/WarehouseTransfer";
import StockCount from "./pages/StockCount";
import InventoryAdjustment from "./pages/InventoryAdjustment";
import ItemMovementCard from "./pages/ItemMovementCard";
import CustomerStatement from "./pages/CustomerStatement";
import SupplierStatement from "./pages/SupplierStatement";
import TrialBalance from "./pages/TrialBalance";
import GeneralLedger from "./pages/GeneralLedger";
import JournalReport from "./pages/JournalReport";
import CashBook from "./pages/CashBook";
import FinancialReports from "./pages/FinancialReports";
import GoLive from "./pages/GoLive";
import ItemEdit from "./pages/ItemEdit";

function Router() {
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/dashboard"} component={Dashboard} />
      <Route path={"/products"} component={Products} />
      <Route path={"/items/new"} component={ItemEdit} />
      <Route path={"/items/:id/edit"} component={ItemEdit} />
      <Route path={"/inventory"} component={Inventory} />
      <Route path={"/sales"} component={Sales} />
      <Route path={"/sales/new"} component={SalesCreate} />
      <Route path={"/sales/:id"} component={SalesView} />
      <Route path="/pos" component={POS} />
      <Route path="/pos-reports" component={POSReports} />
      <Route path={"/customers"} component={Customers} />
      <Route path={"/suppliers"} component={Suppliers} />
      <Route path={"/purchases"} component={Purchases} />
      <Route path={"/purchases/new"} component={PurchaseInvoice} />
      <Route path={"/purchases/:id"} component={PurchaseInvoice} />
      <Route path={"/supplier-payment"} component={SupplierPayment} />
      <Route path={"/payments"} component={Payments} />
      <Route path={"/accounting"} component={Accounting} />
      <Route path={"/reports"} component={Reports} />
      <Route path={"/approvals"} component={Approvals} />
      <Route path={"/settings"} component={Settings} />
      <Route path={"/sales-reps"} component={SalesReps} />
      <Route path={"/price-lists"} component={PriceLists} />
      <Route path={"/disposal"} component={Disposal} />
      <Route path={"/zatca"} component={ZATCA} />
      <Route path={"/users"} component={UserManagement} />
      <Route path={"/stock-card"} component={StockCard} />
      <Route path={"/audit-log"} component={AuditLog} />
      <Route path={"/receipt-voucher"} component={ReceiptVoucher} />
      <Route path={"/aging-report"} component={AgingReport} />
      <Route path="/profitability" component={Profitability} />
      <Route path="/vat-zatca" component={VatZatca} />
      <Route path={"/reconciliation"} component={Reconciliation} />
      <Route path={"/expenses-advanced"} component={ExpensesAdvanced} />
      <Route path={"/alerts-center"} component={AlertsCenter} />
      <Route path={"/warehouse-transfer/new"} component={WarehouseTransfer} />
      <Route path={"/warehouse-transfer/:id"} component={WarehouseTransfer} />
      <Route path={"/stock-count/new"} component={StockCount} />
      <Route path={"/stock-count/:id"} component={StockCount} />
      <Route path={"/inventory-adjustment/new"} component={InventoryAdjustment} />
      <Route path={"/inventory-adjustment/:id"} component={InventoryAdjustment} />
      <Route path={"/item-movement-card"} component={ItemMovementCard} />
      <Route path={"/item-movement-card/:productId"} component={ItemMovementCard} />
      <Route path={"/customer-statement"} component={CustomerStatement} />
      <Route path={"/supplier-statement"} component={SupplierStatement} />
      <Route path="/trial-balance" component={TrialBalance} />
      <Route path="/general-ledger" component={GeneralLedger} />
      <Route path="/journal-report" component={JournalReport} />
      <Route path="/cash-book" component={CashBook} />
      <Route path="/financial-reports" component={FinancialReports} />
      <Route path="/go-live" component={GoLive} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
