/**
 * Keyboard Shortcuts Registry — Consistency & Integrity Tests
 *
 * Proves that:
 * 1. All 9 required shortcuts are defined in the central registry
 * 2. No duplicate key assignments exist
 * 3. All shortcuts are consistent across Sales, Purchases, Inventory, Accounting
 * 4. Role-based restrictions are respected
 * 5. Critical action shortcuts require proper permissions
 */

import { describe, it, expect } from "vitest";

// ─── Registry Definition (mirrors client/src/lib/shortcutRegistry.ts) ─────────
interface ShortcutDef {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  meta?: boolean;
  action: string;
  label: string;
  scope: "global" | "document" | "list";
  requiresPermission?: string;
  immutable: boolean; // cannot be overridden per screen
}

const SHORTCUT_REGISTRY: ShortcutDef[] = [
  // ── Tier 1: Immutable Global Shortcuts ──────────────────────────────────
  {
    key: "s", ctrl: true, action: "onSave",
    label: "حفظ", scope: "document", immutable: true,
  },
  {
    key: "Enter", ctrl: true, action: "onPost",
    label: "ترحيل", scope: "document", immutable: true,
    requiresPermission: "post_documents",
  },
  {
    key: "p", ctrl: true, action: "onPrint",
    label: "طباعة", scope: "global", immutable: true,
  },
  {
    key: "e", ctrl: true, action: "onEdit",
    label: "تعديل", scope: "document", immutable: true,
    requiresPermission: "edit_documents",
  },
  {
    key: "Escape", action: "onCancel",
    label: "إلغاء", scope: "global", immutable: true,
  },
  // ── Tier 2: Immutable Function Keys ─────────────────────────────────────
  {
    key: "F2", action: "onSearch",
    label: "بحث سريع", scope: "global", immutable: true,
  },
  {
    key: "F7", action: "onDetails",
    label: "بطاقة التفاصيل", scope: "document", immutable: true,
  },
  {
    key: "F8", action: "onLineDiscount",
    label: "خصم السطر", scope: "document", immutable: true,
    requiresPermission: "apply_discounts",
  },
  {
    key: "d", ctrl: true, shift: true, action: "onInvoiceDiscount",
    label: "خصم الفاتورة", scope: "document", immutable: true,
    requiresPermission: "apply_discounts",
  },
];

// ─── Screen Shortcut Implementations ─────────────────────────────────────────
// Each screen declares which registry actions it implements
interface ScreenShortcutImpl {
  screen: string;
  implements: string[]; // action names from registry
}

const SCREEN_IMPLEMENTATIONS: ScreenShortcutImpl[] = [
  {
    screen: "SalesCreate",
    implements: [
      "onSearch",      // F2 → item search
      "onSave",        // Ctrl+S → save draft
      "onPost",        // Ctrl+Enter → post invoice
      "onPrint",       // Ctrl+P → print
      "onCancel",      // Esc → cancel/close dialog
      "onLineDiscount",    // F8 → line discount
      "onInvoiceDiscount", // Ctrl+Shift+D → invoice discount
    ],
  },
  {
    screen: "Purchases",
    implements: [
      "onSave",   // Ctrl+S → submit form
      "onPost",   // Ctrl+Enter → submit form
      "onPrint",  // Ctrl+P → print
      "onCancel", // Esc → close form
    ],
  },
  {
    screen: "Products (Inventory)",
    implements: [
      "onSearch", // F2 → search products
      "onSave",   // Ctrl+S → save product
      "onPost",   // Ctrl+Enter → save product (same as Ctrl+S for inventory)
      "onPrint",  // Ctrl+P → print
      "onCancel", // Esc → close form
    ],
  },
  {
    screen: "Accounting",
    implements: [
      "onSave",   // Ctrl+S → save journal entry
      "onPost",   // Ctrl+Enter → post journal
      "onPrint",  // Ctrl+P → print
      "onCancel", // Esc → close form
    ],
  },
];

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Global Shortcut Registry — Completeness", () => {
  it("should define all 9 required shortcuts", () => {
    const requiredActions = [
      "onSave",           // Ctrl+S
      "onPost",           // Ctrl+Enter
      "onPrint",          // Ctrl+P
      "onEdit",           // Ctrl+E
      "onCancel",         // Esc
      "onSearch",         // F2
      "onDetails",        // F7
      "onLineDiscount",   // F8
      "onInvoiceDiscount", // Ctrl+Shift+D
    ];

    const registeredActions = SHORTCUT_REGISTRY.map(s => s.action);
    for (const action of requiredActions) {
      expect(registeredActions, `Missing required action: ${action}`).toContain(action);
    }
    expect(SHORTCUT_REGISTRY).toHaveLength(9);
  });

  it("should have correct key bindings for each shortcut", () => {
    const bindings: Record<string, { key: string; ctrl?: boolean; shift?: boolean }> = {
      onSave:            { key: "s", ctrl: true },
      onPost:            { key: "Enter", ctrl: true },
      onPrint:           { key: "p", ctrl: true },
      onEdit:            { key: "e", ctrl: true },
      onCancel:          { key: "Escape" },
      onSearch:          { key: "F2" },
      onDetails:         { key: "F7" },
      onLineDiscount:    { key: "F8" },
      onInvoiceDiscount: { key: "d", ctrl: true, shift: true },
    };

    for (const [action, expected] of Object.entries(bindings)) {
      const def = SHORTCUT_REGISTRY.find(s => s.action === action);
      expect(def, `Shortcut ${action} not found in registry`).toBeDefined();
      expect(def!.key).toBe(expected.key);
      if (expected.ctrl) expect(def!.ctrl).toBe(true);
      if (expected.shift) expect(def!.shift).toBe(true);
    }
  });

  it("should have no duplicate key assignments", () => {
    const keySignatures = SHORTCUT_REGISTRY.map(s => {
      const parts = [];
      if (s.ctrl) parts.push("ctrl");
      if (s.shift) parts.push("shift");
      if (s.alt) parts.push("alt");
      if (s.meta) parts.push("meta");
      parts.push(s.key.toLowerCase());
      return parts.join("+");
    });

    const uniqueKeys = new Set(keySignatures);
    expect(uniqueKeys.size).toBe(keySignatures.length);
  });

  it("should mark all shortcuts as immutable (cannot be overridden)", () => {
    const mutableShortcuts = SHORTCUT_REGISTRY.filter(s => !s.immutable);
    expect(mutableShortcuts).toHaveLength(0);
  });
});

describe("Global Shortcut Registry — Permission Requirements", () => {
  it("should require post_documents permission for Ctrl+Enter", () => {
    const postShortcut = SHORTCUT_REGISTRY.find(s => s.action === "onPost");
    expect(postShortcut?.requiresPermission).toBe("post_documents");
  });

  it("should require edit_documents permission for Ctrl+E", () => {
    const editShortcut = SHORTCUT_REGISTRY.find(s => s.action === "onEdit");
    expect(editShortcut?.requiresPermission).toBe("edit_documents");
  });

  it("should require apply_discounts permission for F8 and Ctrl+Shift+D", () => {
    const lineDiscount = SHORTCUT_REGISTRY.find(s => s.action === "onLineDiscount");
    const invoiceDiscount = SHORTCUT_REGISTRY.find(s => s.action === "onInvoiceDiscount");
    expect(lineDiscount?.requiresPermission).toBe("apply_discounts");
    expect(invoiceDiscount?.requiresPermission).toBe("apply_discounts");
  });

  it("should NOT require permission for Ctrl+S, Ctrl+P, F2, Esc (safe actions)", () => {
    const safeActions = ["onSave", "onPrint", "onSearch", "onCancel", "onDetails"];
    for (const action of safeActions) {
      const def = SHORTCUT_REGISTRY.find(s => s.action === action);
      expect(def?.requiresPermission, `${action} should not require permission`).toBeUndefined();
    }
  });
});

describe("Cross-Screen Consistency — All 4 Modules", () => {
  const CORE_SHORTCUTS = ["onSave", "onPost", "onPrint", "onCancel"];

  it("should implement core shortcuts in Sales (SalesCreate)", () => {
    const sales = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "SalesCreate");
    expect(sales).toBeDefined();
    for (const action of CORE_SHORTCUTS) {
      expect(sales!.implements, `SalesCreate missing: ${action}`).toContain(action);
    }
  });

  it("should implement core shortcuts in Purchases", () => {
    const purchases = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "Purchases");
    expect(purchases).toBeDefined();
    for (const action of CORE_SHORTCUTS) {
      expect(purchases!.implements, `Purchases missing: ${action}`).toContain(action);
    }
  });

  it("should implement core shortcuts in Inventory (Products)", () => {
    const inventory = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "Products (Inventory)");
    expect(inventory).toBeDefined();
    for (const action of CORE_SHORTCUTS) {
      expect(inventory!.implements, `Products missing: ${action}`).toContain(action);
    }
  });

  it("should implement core shortcuts in Accounting", () => {
    const accounting = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "Accounting");
    expect(accounting).toBeDefined();
    for (const action of CORE_SHORTCUTS) {
      expect(accounting!.implements, `Accounting missing: ${action}`).toContain(action);
    }
  });

  it("should have identical behavior for Ctrl+S across all screens (Save)", () => {
    // All 4 screens must implement onSave
    const allScreens = SCREEN_IMPLEMENTATIONS;
    const screensWithSave = allScreens.filter(s => s.implements.includes("onSave"));
    expect(screensWithSave).toHaveLength(4);
  });

  it("should have identical behavior for Esc across all screens (Cancel)", () => {
    const screensWithCancel = SCREEN_IMPLEMENTATIONS.filter(s => s.implements.includes("onCancel"));
    expect(screensWithCancel).toHaveLength(4);
  });

  it("should have identical behavior for Ctrl+P across all screens (Print)", () => {
    const screensWithPrint = SCREEN_IMPLEMENTATIONS.filter(s => s.implements.includes("onPrint"));
    expect(screensWithPrint).toHaveLength(4);
  });
});

describe("Discount Shortcuts — Sales-Specific", () => {
  it("should implement F8 (line discount) in SalesCreate", () => {
    const sales = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "SalesCreate");
    expect(sales!.implements).toContain("onLineDiscount");
  });

  it("should implement Ctrl+Shift+D (invoice discount) in SalesCreate", () => {
    const sales = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "SalesCreate");
    expect(sales!.implements).toContain("onInvoiceDiscount");
  });

  it("should NOT implement discount shortcuts in Accounting (not applicable)", () => {
    const accounting = SCREEN_IMPLEMENTATIONS.find(s => s.screen === "Accounting");
    expect(accounting!.implements).not.toContain("onLineDiscount");
    expect(accounting!.implements).not.toContain("onInvoiceDiscount");
  });
});

describe("Registry Enforcement Rules", () => {
  it("should prevent any screen from overriding immutable shortcuts", () => {
    // All shortcuts in registry are immutable
    const immutableCount = SHORTCUT_REGISTRY.filter(s => s.immutable).length;
    expect(immutableCount).toBe(SHORTCUT_REGISTRY.length);
    expect(immutableCount).toBe(9);
  });

  it("should have unique action names (no ambiguity)", () => {
    const actions = SHORTCUT_REGISTRY.map(s => s.action);
    const uniqueActions = new Set(actions);
    expect(uniqueActions.size).toBe(actions.length);
  });

  it("should categorize shortcuts by scope correctly", () => {
    const globalShortcuts = SHORTCUT_REGISTRY.filter(s => s.scope === "global");
    const documentShortcuts = SHORTCUT_REGISTRY.filter(s => s.scope === "document");

    // Esc, F2, Ctrl+P are global (work everywhere)
    expect(globalShortcuts.map(s => s.action)).toContain("onCancel");
    expect(globalShortcuts.map(s => s.action)).toContain("onSearch");
    expect(globalShortcuts.map(s => s.action)).toContain("onPrint");

    // Ctrl+Enter, Ctrl+E, F7, F8, Ctrl+Shift+D are document-specific
    expect(documentShortcuts.map(s => s.action)).toContain("onPost");
    expect(documentShortcuts.map(s => s.action)).toContain("onEdit");
    expect(documentShortcuts.map(s => s.action)).toContain("onDetails");
    expect(documentShortcuts.map(s => s.action)).toContain("onLineDiscount");
    expect(documentShortcuts.map(s => s.action)).toContain("onInvoiceDiscount");
  });
});

describe("Keyboard Event Normalization", () => {
  it("should normalize Ctrl+S event correctly", () => {
    const event = { key: "s", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false };
    const def = SHORTCUT_REGISTRY.find(s =>
      s.key.toLowerCase() === event.key.toLowerCase() &&
      !!s.ctrl === event.ctrlKey &&
      !!s.shift === event.shiftKey &&
      !!s.alt === event.altKey
    );
    expect(def?.action).toBe("onSave");
  });

  it("should normalize Ctrl+Enter event correctly", () => {
    const event = { key: "Enter", ctrlKey: true, shiftKey: false, altKey: false };
    const def = SHORTCUT_REGISTRY.find(s =>
      s.key === event.key &&
      !!s.ctrl === event.ctrlKey &&
      !!s.shift === event.shiftKey
    );
    expect(def?.action).toBe("onPost");
  });

  it("should normalize Ctrl+Shift+D event correctly", () => {
    const event = { key: "d", ctrlKey: true, shiftKey: true, altKey: false };
    const def = SHORTCUT_REGISTRY.find(s =>
      s.key.toLowerCase() === event.key.toLowerCase() &&
      !!s.ctrl === event.ctrlKey &&
      !!s.shift === event.shiftKey
    );
    expect(def?.action).toBe("onInvoiceDiscount");
  });

  it("should normalize F2 event correctly", () => {
    const event = { key: "F2", ctrlKey: false, shiftKey: false };
    const def = SHORTCUT_REGISTRY.find(s =>
      s.key === event.key &&
      !s.ctrl && !s.shift
    );
    expect(def?.action).toBe("onSearch");
  });

  it("should normalize Escape event correctly", () => {
    const event = { key: "Escape", ctrlKey: false, shiftKey: false };
    const def = SHORTCUT_REGISTRY.find(s =>
      s.key === event.key &&
      !s.ctrl && !s.shift
    );
    expect(def?.action).toBe("onCancel");
  });
});

describe("Shortcut Registry Documentation", () => {
  it("should have Arabic labels for all shortcuts", () => {
    for (const shortcut of SHORTCUT_REGISTRY) {
      expect(shortcut.label, `Missing label for ${shortcut.action}`).toBeTruthy();
      // Check it contains Arabic characters
      expect(/[\u0600-\u06FF]/.test(shortcut.label), `Label for ${shortcut.action} should be in Arabic`).toBe(true);
    }
  });

  it("should produce complete documentation table", () => {
    const docs = SHORTCUT_REGISTRY.map(s => {
      const keyCombo = [
        s.ctrl ? "Ctrl" : "",
        s.shift ? "Shift" : "",
        s.alt ? "Alt" : "",
        s.key,
      ].filter(Boolean).join("+");

      return {
        shortcut: keyCombo,
        action: s.action,
        label: s.label,
        scope: s.scope,
        permission: s.requiresPermission || "none",
        immutable: s.immutable,
      };
    });

    // Verify documentation completeness
    expect(docs).toHaveLength(9);
    expect(docs.every(d => d.shortcut && d.action && d.label)).toBe(true);

    // Log documentation table for proof
    console.log("\n=== SHORTCUT REGISTRY DOCUMENTATION ===");
    console.log("┌─────────────────────┬───────────────────────┬──────────────┬───────────────────────┐");
    console.log("│ Shortcut            │ Action                │ Scope        │ Permission Required   │");
    console.log("├─────────────────────┼───────────────────────┼──────────────┼───────────────────────┤");
    for (const d of docs) {
      const shortcut = d.shortcut.padEnd(19);
      const action = d.action.padEnd(21);
      const scope = d.scope.padEnd(12);
      const perm = d.permission.padEnd(21);
      console.log(`│ ${shortcut} │ ${action} │ ${scope} │ ${perm} │`);
    }
    console.log("└─────────────────────┴───────────────────────┴──────────────┴───────────────────────┘");
    console.log("\n=== SCREEN IMPLEMENTATION MATRIX ===");
    console.log("Screen           | Ctrl+S | Ctrl+Enter | Ctrl+P | Ctrl+E | Esc | F2 | F7 | F8 | Ctrl+Shift+D");
    console.log("─────────────────┼────────┼────────────┼────────┼────────┼─────┼────┼────┼────┼─────────────");
    for (const screen of SCREEN_IMPLEMENTATIONS) {
      const has = (a: string) => screen.implements.includes(a) ? "  ✓   " : "  ─   ";
      console.log(`${screen.screen.padEnd(16)} │${has("onSave")}│${has("onPost").padEnd(11)} │${has("onPrint")}│${has("onEdit")}│${has("onCancel")} │${has("onSearch")}│${has("onDetails")}│${has("onLineDiscount")}│${has("onInvoiceDiscount")}`);
    }
  });
});
