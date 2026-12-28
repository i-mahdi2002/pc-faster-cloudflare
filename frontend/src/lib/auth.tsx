import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiRequest } from "@/lib/api/client";

export type Address = {
  id: string;
  title: string;
  receiver: string;
  phone: string;
  province: string;
  city: string;
  detail: string;
  postalCode: string;
  isDefault: boolean;
};
export type Notice = {
  id: string;
  title: string;
  body: string;
  date: string;
  unread: boolean;
  kind: "order" | "promo" | "system";
};
export type DemoUser = {
  id: number;
  name: string;
  phone: string;
  email: string;
  role: "customer" | "admin";
};

type AddressInput = Omit<Address, "id">;
type ApiAddress = Omit<Address, "id" | "postalCode" | "isDefault"> & {
  id: number;
  postal_code: string;
  is_default: number | boolean;
};
type ApiNotice = {
  id: number;
  title: string;
  body: string;
  kind: string;
  created_at: string;
  unread: boolean;
};
type ApiUser = { id: number; name: string; email: string; phone?: string | null };

interface AuthContextValue {
  user: DemoUser | null;
  addresses: Address[];
  notices: Notice[];
  loading: boolean;
  login: (identity: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  addAddress: (address: AddressInput) => Promise<void>;
  removeAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<void>;
  markNoticeRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthContextValue>(null as unknown as AuthContextValue);

function mapUser(user: ApiUser): DemoUser {
  return { id: user.id, name: user.name, email: user.email, phone: user.phone || "", role: "customer" };
}
function mapAddress(address: ApiAddress): Address {
  return {
    id: String(address.id),
    title: address.title,
    receiver: address.receiver,
    phone: address.phone,
    province: address.province,
    city: address.city,
    detail: address.detail,
    postalCode: address.postal_code,
    isDefault: address.is_default === true || address.is_default === 1,
  };
}
function mapNotice(notice: ApiNotice): Notice {
  const kind = notice.kind === "order" || notice.kind === "promo" ? notice.kind : "system";
  return {
    id: String(notice.id),
    title: notice.title,
    body: notice.body,
    date: notice.created_at,
    unread: notice.unread,
    kind,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);

  const clearCustomer = useCallback(() => {
    setUser(null);
    setAddresses([]);
    setNotices([]);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await apiRequest<{ user: ApiUser }>("/customer/me");
      setUser(mapUser(me.user));
      const [addressResult, noticeResult] = await Promise.all([
        apiRequest<{ data: ApiAddress[] }>("/customer/addresses"),
        apiRequest<{ data: ApiNotice[] }>("/customer/notifications"),
      ]);
      setAddresses((addressResult.data || []).map(mapAddress));
      setNotices((noticeResult.data || []).map(mapNotice));
    } catch (error) {
      // A 401 is the normal signed-out state; network/other errors also leave private UI closed.
      clearCustomer();
    } finally {
      setLoading(false);
    }
  }, [clearCustomer]);

  useEffect(() => { void refresh(); }, [refresh]);

  const login = useCallback(async (identity: string, password: string) => {
    try {
      const result = await apiRequest<{ user: ApiUser }>("/customer/login", {
        method: "POST",
        body: JSON.stringify({ identity, password }),
      });
      setUser(mapUser(result.user));
      await refresh();
      return true;
    } catch {
      return false;
    }
  }, [refresh]);

  const register = useCallback(async (name: string, email: string, password: string) => {
    try {
      const result = await apiRequest<{ user: ApiUser }>("/customer/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      setUser(mapUser(result.user));
      await refresh();
      return true;
    } catch {
      return false;
    }
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/customer/logout", { method: "POST" });
    } finally {
      clearCustomer();
    }
  }, [clearCustomer]);

  const addAddress = useCallback(async (address: AddressInput) => {
    const result = await apiRequest<{ address: ApiAddress }>("/customer/addresses", {
      method: "POST",
      body: JSON.stringify({
        title: address.title,
        receiver: address.receiver,
        phone: address.phone,
        province: address.province,
        city: address.city,
        detail: address.detail,
        postal_code: address.postalCode,
        is_default: address.isDefault,
      }),
    });
    if (result.address) setAddresses(old => [mapAddress(result.address), ...old.filter(item => !result.address.is_default || !item.isDefault)]);
    else await refresh();
  }, [refresh]);

  const removeAddress = useCallback(async (id: string) => {
    await apiRequest<void>(`/customer/addresses/${encodeURIComponent(id)}`, { method: "DELETE" });
    await refresh();
  }, [refresh]);

  const setDefaultAddress = useCallback(async (id: string) => {
    await apiRequest<{ success: boolean }>(`/customer/addresses/${encodeURIComponent(id)}/default`, { method: "POST" });
    await refresh();
  }, [refresh]);

  const markNoticeRead = useCallback(async (id: string) => {
    await apiRequest<{ success: boolean }>(`/customer/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
    setNotices(old => old.map(item => item.id === id ? { ...item, unread: false } : item));
  }, []);

  const markAllRead = useCallback(async () => {
    await apiRequest<{ success: boolean }>("/customer/notifications/read-all", { method: "POST" });
    setNotices(old => old.map(item => ({ ...item, unread: false })));
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user, addresses, notices, loading, login, logout, register,
    addAddress, removeAddress, setDefaultAddress, markNoticeRead, markAllRead, refresh,
  }), [user, addresses, notices, loading, login, logout, register, addAddress, removeAddress, setDefaultAddress, markNoticeRead, markAllRead, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
