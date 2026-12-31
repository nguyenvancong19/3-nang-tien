import { Bell, BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "./data";
import { Sheet } from "./ui";

const supported = () =>
  window.isSecureContext &&
  "serviceWorker" in navigator &&
  "Notification" in window &&
  "PushManager" in window;
async function registration() {
  const registration =
    (await navigator.serviceWorker.getRegistration("/")) ??
    (await navigator.serviceWorker.register("/sw.js"));
  if (!registration.active) return navigator.serviceWorker.ready;

  return registration;
}
export async function disablePush() {
  if (!supported()) return;
  const sub = await (
    await navigator.serviceWorker.getRegistration("/")
  )?.pushManager.getSubscription();
  if (!sub) return;
  const removed = await sub.unsubscribe().catch(() => false);
  try {
    await api("push/subscriptions", { endpoint: sub.endpoint }, "DELETE");
  } catch (e) {
    if (!removed) throw e;
  }
}

export function Notifications({ userId }: { userId: string }) {
  const [show, open] = useState(false),
    [enabled, set] = useState(false),
    [busy, lock] = useState(false),
    [hint, info] = useState(""),
    [key, setKey] = useState<string | null>();
  useEffect(() => {
    let active = true;
    async function init() {
      if (!supported()) {
        info(
          "Cần HTTPS và trình duyệt hỗ trợ thông báo. Trên iPhone hãy mở từ biểu tượng đã thêm vào Màn hình chính.",
        );
        return;
      }
      const { publicKey } = await api<{ publicKey: string | null }>("push/key");
      if (!active) return;
      setKey(publicKey);
      if (!publicKey) {
        info("Máy chủ chưa cấu hình khóa Web Push.");
        return;
      }
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (!sub || !active) return;
      if (Notification.permission !== "granted") {
        await disablePush();
        return;
      }
      if (localStorage.pushOwner !== userId || !sameKey(sub, publicKey)) {
        await disablePush();
        return;
      }
      await api("push/subscriptions", sub.toJSON());
      if (active) set(true);
    }
    init().catch(() => {
      if (active)
        info("Không kiểm tra được đăng ký. Hãy mở lại ứng dụng khi có mạng.");
    });
    return () => {
      active = false;
    };
  }, [userId]);
  async function toggle() {
    lock(true);
    info("");
    try {
      if (enabled) {
        await disablePush();
        localStorage.removeItem("pushOwner");
        set(false);
        return;
      }
      if (!key) return;
      if (
        Notification.permission !== "granted" &&
        (await Notification.requestPermission()) !== "granted"
      )
        throw Error(
          "Hãy cho phép thông báo trong cài đặt trình duyệt hoặc điện thoại.",
        );
      const manager = (await registration()).pushManager;
      const sub =
        (await manager.getSubscription()) ??
        (await manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decode(key),
        }));
      try {
        await api("push/subscriptions", sub.toJSON());
      } catch (e) {
        await sub.unsubscribe().catch(() => false);
        throw e;
      }
      localStorage.pushOwner = userId;
      set(true);
    } catch (e) {
      info((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button
        className="push-toggle"
        title="Thông báo"
        aria-label="Thông báo"
        onClick={() => open(true)}
      >
        {enabled ? <BellRing /> : <Bell />}
        {!enabled && key && <span className="push-dot" aria-hidden="true" />}
      </button>
      {show && (
        <Sheet title="Thông báo trên máy này" close={() => open(false)}>
          <section className="stack">
            <p>
              {enabled
                ? "Đã bật thông báo trên thiết bị này."
                : "Bật để nhận tin nhắn gia đình và đơn mới từ người khác, kể cả khi đóng app."}
            </p>
            {hint && <p role="status">{hint}</p>}
            {key && (
              <button
                disabled={busy}
                className={enabled ? "soft" : "primary"}
                onClick={toggle}
              >
                {busy
                  ? "Đang cập nhật…"
                  : enabled
                    ? "Tắt thông báo"
                    : "Bật thông báo"}
              </button>
            )}
            {enabled && (
              <button
                className="soft"
                disabled={busy}
                onClick={async () => {
                  lock(true);
                  try {
                    const sub = await (
                      await registration()
                    ).pushManager.getSubscription();
                    if (!sub)
                      throw Error("Hãy bật lại thông báo trên máy này.");
                    await api("push/test", { endpoint: sub.endpoint });
                    info("Đã gửi thử. Hãy kiểm tra trung tâm thông báo.");
                  } catch (error) {
                    info((error as Error).message);
                  } finally {
                    lock(false);
                  }
                }}
              >
                Gửi thông báo thử
              </button>
            )}
            <small>
              Quyền nhận tin được lưu riêng trên từng thiết bị. Trên iPhone, mở
              ứng dụng từ Màn hình chính.
            </small>
          </section>
        </Sheet>
      )}
    </>
  );
}
function decode(key: string) {
  return Uint8Array.from(
    atob(
      key
        .replaceAll("-", "+")
        .replaceAll("_", "/")
        .padEnd(Math.ceil(key.length / 4) * 4, "="),
    ),
    (c) => c.charCodeAt(0),
  );
}
function sameKey(sub: PushSubscription, key: string) {
  const bytes = sub.options.applicationServerKey;
  if (!bytes) return false;
  const old = new Uint8Array(bytes),
    expected = decode(key);
  return (
    old.length === expected.length && old.every((b, i) => b === expected[i])
  );
}
