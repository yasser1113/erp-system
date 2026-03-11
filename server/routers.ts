import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { dashboardRouter } from "./routers/dashboard";
import { productsRouter } from "./routers/products";
import { inventoryRouter } from "./routers/inventory";
import { customersRouter } from "./routers/customers";
import { suppliersRouter } from "./routers/suppliers";
import { salesRouter } from "./routers/sales";
import { purchasesRouter } from "./routers/purchases";
import { paymentsRouter } from "./routers/payments";
import { accountingRouter } from "./routers/accounting";
import { reportsRouter } from "./routers/reports";
import { notificationsRouter } from "./routers/notifications";
import { settingsRouter } from "./routers/settings";
import { approvalsRouter } from "./routers/approvals";
import { auditRouter } from "./routers/audit";
import { salesRepsRouter } from "./routers/salesReps";
import { priceListsRouter } from "./routers/priceLists";
import { disposalRouter } from "./routers/disposal";
import { zatcaRouter } from "./routers/zatca";
import { vatZatcaRouter } from "./routers/vat-zatca";
import { paymentAllocationsRouter, departmentTagsRouter } from "./routers/paymentAllocations";
import { posReportsRouter } from "./routers/posReports";
import { posShiftRouter } from "./routers/posShift";
import { goLiveRouter } from "./routers/goLive";
import { usersRouter } from "./routers/users";
import { reversalsRouter } from "./routers/reversals";
import { agingRouter } from "./routers/aging";
import { profitabilityRouter } from "./routers/profitability";
import { expensesAdvancedRouter } from "./routers/expenses-advanced";
import { rbacRouter, settingsRouter as rbacSettingsRouter, alertsRouter } from "./routers/rbac-alerts";
import { reconciliationRouter } from "./routers/reconciliation";
import { commandPaletteRouter } from "./routers/commandPalette";
import { branchesRouter } from "./routers/branches";
import { inventoryControlRouter } from "./routers/inventoryControl";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  dashboard: dashboardRouter,
  products: productsRouter,
  inventory: inventoryRouter,
  customers: customersRouter,
  suppliers: suppliersRouter,
  sales: salesRouter,
  purchases: purchasesRouter,
  payments: paymentsRouter,
  accounting: accountingRouter,
  reports: reportsRouter,
  notifications: notificationsRouter,
  settings: settingsRouter,
  approvals: approvalsRouter,
  audit: auditRouter,
  salesReps: salesRepsRouter,
  priceLists: priceListsRouter,
  disposal: disposalRouter,
  zatca: zatcaRouter,
  vatZatca: vatZatcaRouter,
  paymentAllocations: paymentAllocationsRouter,
  departmentTags: departmentTagsRouter,
  posReports: posReportsRouter,
  posShift: posShiftRouter,
  goLive: goLiveRouter,
  users: usersRouter,
  reversals: reversalsRouter,
  aging: agingRouter,
  profitability: profitabilityRouter,
  expensesAdv: expensesAdvancedRouter,
  rbac: rbacRouter,
  sysSettings: rbacSettingsRouter,
  alerts: alertsRouter,
  reconciliation: reconciliationRouter,
  commandPalette: commandPaletteRouter,
  branches: branchesRouter,
  inventoryControl: inventoryControlRouter,
});

export type AppRouter = typeof appRouter;
