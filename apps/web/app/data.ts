import { useEffect, useState } from "react";
export type Person = { id: string; name: string };
export type User = Person & {
  username: string;
  role: "ADMIN" | "USER";
  locked: boolean;
};
export type Config = {
  shopName: string;
  shopAddress: string | null;
  bankId: string | null;
  accountNo: string | null;
  accountName: string | null;
  lowStockThreshold: string;
  logo: string | null;
  themeColor: string;
  fontSizeScale: number;
  fields: string[];
  categories: string[];
  units: string[];
  quickNotes: string[];
  showCost: boolean;
  updatedAt: string;
};
export type Product = Person & {
  unit: string;
  category: string;
  active: boolean;
};
export type Stock = {
  id: string;
  product: Product;
  received: string;
  reserved: string;
  sold: string;
  discarded: string;
  transferredOut: string;
  available: string;
  cost?: string;
  price: string;
};
export type Order = {
  mapPin?: string | null;
  id: string;
  updatedAt: string;
  createdAt: string;
  name: string | null;
  phone: string | null;
  address: string | null;
  notes: string[];
  driver: Person | null;
  creator: Person;
  photoIds: string[];
  deletedAt: string | null;
  status: "PENDING" | "DELIVERING" | "COMPLETED" | "CANCELLED";
  total: number;
  items: {
    inventoryId: string;
    inventory: { product: Product };
    price: string;
    quantity: string;
    subtotal: number;
  }[];
};
export type Message = {
  id: string;
  sender: Person;
  body: string;
  photoId: string | null;
  orderId: string | null;
  createdAt: string;
};
export type Report = {
  total: number;
  cash: number;
  transfer: number;
  collected: number;
  grossProfit: number;
  drivers: (Person & {
    cash: number;
    transfer: number;
    pendingCash: number;
    pendingTransfer: number;
  })[];
};
export type Log = {
  id: string;
  actor: Person;
  action: string;
  orderId: string;
  createdAt: string;
  before: unknown;
  after: unknown;
};
export type Refresh = { version: number; fail: (msg: string) => void };
export function businessDay(offset = 0) {
  return new Date(Date.now() + 25200000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export type Save = (
  path: string,
  data: object,
  method?: string,
) => Promise<boolean>;
export const money = (value: number | string) =>
  Number(value).toLocaleString("vi-VN") + " ₫";
export const time = (date: string) =>
  new Date(date).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
export const fields = {
  name: "Tên khách",
  phone: "Điện thoại",
  address: "Địa chỉ",
  notes: "Ghi chú",
};
export function logout() {
  localStorage.removeItem("pushOwner");
  localStorage.removeItem("token");
  if ("serviceWorker" in navigator)
    navigator.serviceWorker
      .getRegistration("/")
      .then(async (reg) => {
        if (!reg) return;
        const list = await reg.getNotifications();
        list.forEach((n) => n.close());
        if ("pushManager" in reg && !localStorage.getItem("token"))
          await (await reg.pushManager.getSubscription())?.unsubscribe();
      })
      .catch(() => {});
  location.replace("/");
}
class TemporaryConnectionError extends Error {}
export async function request(
  path: string,
  data?: object,
  method = data ? "POST" : "GET",
): Promise<Response> {
  const session = localStorage.getItem("token");
  const response = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    headers: {
      ...(data instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      Authorization: "Bearer " + session,
    },
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
  if (
    response.status === 401 &&
    path !== "auth/login" &&
    session &&
    session === localStorage.getItem("token")
  )
    logout();
  if (
    [502, 503, 504].includes(response.status) ||
    response.headers.get("content-type")?.includes("text/html")
  )
    throw new TemporaryConnectionError(
      "Máy chủ đang kết nối lại. Hãy kiểm tra dữ liệu trước khi gửi lại.",
    );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw Error(
      response.status === 401
        ? "Sai tài khoản hoặc mật khẩu"
        : response.status === 403
          ? "Bạn không có quyền thực hiện"
          : response.status === 429
            ? "Thử lại sau một phút"
            : response.status === 409
              ? "Dữ liệu trùng hoặc vừa thay đổi"
              : error.message &&
                  ![
                    "Bad Request",
                    "Conflict",
                    "Internal server error",
                  ].includes(error.message)
                ? error.message
                : "Kiểm tra lại thông tin và tồn kho",
    );
  }
  return response;
}
export async function api<T>(
  path: string,
  data?: object,
  method?: string,
): Promise<T> {
  return (await request(path, data, method)).json();
}
export function useData<T>(
  path: string | null,
  version: number,
  fail: (msg: string) => void,
) {
  const [result, set] = useState<{ path: string; value: T }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const read = async () => {
      try {
        const value = await api<T>(path);
        if (active) set({ path, value });
      } catch (e) {
        if (!active) return;
        if (
          (e instanceof TemporaryConnectionError || e instanceof TypeError) &&
          attempts < 5
        ) {
          timer = setTimeout(
            read,
            [1500, 3000, 6000, 12000, 20000][attempts++],
          );
          return;
        }
        fail(
          e instanceof TypeError
            ? "Không kết nối được máy chủ"
            : (e as Error).message,
        );
      }
    };
    void read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path, version, fail]);
  return result?.path === path ? result.value : undefined;
}
