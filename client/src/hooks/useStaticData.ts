/**
 * useStaticData — Local caching for static/semi-static lookups
 *
 * Caches: warehouses, units, accounts, tax rates
 * TTL: 10 minutes (refreshed on window focus)
 * Reduces re-fetches on every component mount
 */
import { trpc } from "@/lib/trpc";

/** Warehouses — rarely change, cache aggressively */
export function useWarehouses() {
  return trpc.settings.getWarehouses.useQuery(undefined, {
    staleTime: 10 * 60 * 1000, // 10 min
    gcTime: 30 * 60 * 1000,    // 30 min
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

/** Units — rarely change */
export function useUnits() {
  return trpc.products.getUnits.useQuery(undefined, {
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

/** Accounts — changes only when chart of accounts is modified */
export function useAccounts() {
  return trpc.accounting.getAccounts.useQuery({}, {
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}

/** Customers list — moderate cache */
export function useCustomersList(limit = 200) {
  return trpc.customers.list.useQuery({ limit }, {
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

/** Suppliers list — moderate cache */
export function useSuppliersList(limit = 200) {
  return trpc.suppliers.list.useQuery({ limit }, {
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}
