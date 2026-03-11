import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createAdminContext(): TrpcContext {
  return {
    user: {
      id: 1,
      openId: "admin-user",
      email: "admin@erp.com",
      name: "مدير النظام",
      loginMethod: "manus",
      role: "admin",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

describe("auth.logout", () => {
  it("يجب أن يمسح الجلسة ويرجع success", async () => {
    const clearedCookies: any[] = [];
    const ctx: TrpcContext = {
      ...createAdminContext(),
      res: {
        clearCookie: (name: string, options: any) => {
          clearedCookies.push({ name, options });
        },
      } as TrpcContext["res"],
    };
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.logout();
    expect(result).toEqual({ success: true });
    expect(clearedCookies).toHaveLength(1);
  });
});

describe("auth.me", () => {
  it("يجب أن يرجع بيانات المستخدم المسجل", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const user = await caller.auth.me();
    expect(user).not.toBeNull();
    expect(user?.role).toBe("admin");
  });

  it("يجب أن يرجع null للمستخدم غير المسجل", async () => {
    const ctx: TrpcContext = {
      user: null,
      req: { protocol: "https", headers: {} } as TrpcContext["req"],
      res: { clearCookie: () => {} } as TrpcContext["res"],
    };
    const caller = appRouter.createCaller(ctx);
    const user = await caller.auth.me();
    expect(user).toBeNull();
  });
});

describe("ERP Router Structure", () => {
  it("يجب أن تكون جميع الـ routers الرئيسية موجودة", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);

    // التحقق من وجود الـ routers
    expect(typeof caller.dashboard.getStats).toBe("function");
    expect(typeof caller.products.list).toBe("function");
    expect(typeof caller.inventory.getMovements).toBe("function");
    expect(typeof caller.customers.list).toBe("function");
    expect(typeof caller.suppliers.list).toBe("function");
    expect(typeof caller.sales.list).toBe("function");
    expect(typeof caller.purchases.list).toBe("function");
    expect(typeof caller.payments.list).toBe("function");
    expect(typeof caller.accounting.getAccounts).toBe("function");
    expect(typeof caller.reports.getSalesSummary).toBe("function");
    expect(typeof caller.approvals.list).toBe("function");
    expect(typeof caller.audit.list).toBe("function");
    expect(typeof caller.settings.getAll).toBe("function");
  });
});

describe("Accounting Router", () => {
  it("يجب أن يكون getAccounts متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.accounting.getAccounts).toBe("function");
  });

  it("يجب أن يكون createJournalEntry متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.accounting.createJournalEntry).toBe("function");
  });

  it("يجب أن يكون getTrialBalance متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.accounting.getTrialBalance).toBe("function");
  });
});

describe("Sales Router", () => {
  it("يجب أن يكون list متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.sales.list).toBe("function");
  });

  it("يجب أن يكون create متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.sales.create).toBe("function");
  });
});

describe("Approvals Router", () => {
  it("يجب أن يكون list متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.approvals.list).toBe("function");
  });

  it("يجب أن يكون approve متاحاً", () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    expect(typeof caller.approvals.approve).toBe("function");
  });
});
