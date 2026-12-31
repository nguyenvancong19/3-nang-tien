"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { Notifications, disablePush } from "./notifications";
import { createPortal } from "react-dom";
import { io } from "socket.io-client";
import {
  Warehouse,
  ClipboardList,
  MessagesSquare,
  ChartNoAxesColumn,
  Settings,
  LogOut,
  ArrowLeft,
  ArrowRight,
  UserRound,
  LockKeyhole,
  Eye,
  EyeOff,
  WifiOff,
} from "lucide-react";
import {
  api,
  User,
  Config,
  Stock,
  Product,
  Order,
  Message,
  Save,
  logout,
  useData,
} from "./data";
import Inventory from "./stock";
import Orders from "./orders";
import SettingsPanel, { Accounts, Profile } from "./admin";
import { Chat, Stats } from "./social";

let sound: AudioContext | undefined;
function enableSound() {
  if (window.AudioContext) {
    sound ??= new AudioContext();
    void sound.resume();
  }
}
function ding() {
  if (!sound || sound.state !== "running") return;
  const gain = sound.createGain(),
    tone = sound.createOscillator();
  tone.frequency.value = 780;
  gain.gain.value = 0.05;
  gain.gain.exponentialRampToValueAtTime(0.0001, sound.currentTime + 0.24);
  tone.connect(gain).connect(sound.destination);
  tone.start();
  tone.stop(sound.currentTime + 0.25);
}
function Login({ enter }: { enter: (token: string) => void }) {
  const [show, toggle] = useState(false),
    [error, fail] = useState(""),
    [busy, set] = useState(false);
  return (
    <main className="login">
      <div className="welcome">
        <img width="88" height="88" alt="" src="/192.png" />
        <h1>Ba Nàng Tiên</h1>
        <p>Quản lý đơn hàng hải sản</p>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          set(true);
          fail("");
          try {
            const { token } = await api<{ token: string }>(
              "auth/login",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
            localStorage.setItem("token", token);
            enter(token);
          } catch (e) {
            fail((e as Error).message);
          } finally {
            set(false);
          }
        }}
      >
        <label>
          Tài khoản
          <div className="search">
            <UserRound />
            <input
              required
              autoCapitalize="none"
              autoComplete="username"
              name="username"
              placeholder="Tên đăng nhập"
            />
          </div>
        </label>
        <label>
          Mật khẩu
          <div className="search">
            <LockKeyhole />
            <input
              required
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
            />
            <button
              type="button"
              aria-label="Hiện hoặc ẩn mật khẩu"
              onClick={() => toggle(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Đang đăng nhập…" : "Đăng nhập"}
          <ArrowRight />
        </button>
      </form>
      <details>
        <summary>Cài ứng dụng trên điện thoại</summary>
        <p>iPhone · Safari → Chia sẻ → Thêm vào Màn hình chính.</p>
        <p>Android · Chrome → ⋮ → Cài đặt ứng dụng.</p>
      </details>
    </main>
  );
}
export default function Shop({ admin = false }: { admin?: boolean }) {
  const [token, enter] = useState<string>();
  useEffect(() => {
    enter(localStorage.getItem("token") || "");
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {});
    document.addEventListener("pointerdown", enableSound, { once: true });
    const sync = () => {
      if (localStorage.getItem("token") !== token) location.reload();
    };
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("storage", sync);
      document.removeEventListener("pointerdown", enableSound);
    };
  }, [token]);
  if (token === undefined)
    return <div className="empty">Đang mở cửa hàng…</div>;
  return token ? (
    <Workspace token={token} admin={admin} />
  ) : (
    <Login enter={enter} />
  );
}
const tabs = [Warehouse, ClipboardList, MessagesSquare, ChartNoAxesColumn];
const labels = ["Kho", "Đơn hàng", "Chat", "Thống kê"];
function tabIndex(search: string) {
  const tab = new URLSearchParams(search).get("tab");
  return tab === "order" ? 1 : tab === "chat" ? 2 : 0;
}
function Workspace({ token, admin }: { token: string; admin: boolean }) {
  const [tab, select] = useState(() => tabIndex(location.search)),
    [room, setRoom] = useState(""),
    [version, refresh] = useState(0),
    [connected, online] = useState(false),
    [presence, setPresence] = useState<string[]>([]),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [unread, mark] = useState(false);
  const [chatVersion, reloadChat] = useState(0);
  const user = useData<User>("auth/me", version, fail);
  const [profileOpen, showProfile] = useState(false);
  const staff = user?.role === "USER";
  const config = useData<Config>(staff ? "settings" : null, version, fail);
  const rows = useData<Stock[]>(staff ? "inventory" : null, version, fail);
  const products = useData<Product[]>(staff ? "products" : null, version, fail);
  const orders = useData<Order[]>(staff ? "orders" : null, version, fail);
  const current = useRef({ tab, room });
  current.current = { tab, room };
  const sync = useCallback(() => {
    refresh((n) => n + 1);
    reloadChat((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!user || !staff) return;
    const socket = io({ auth: { token } });
    socket.on("connect", () => {
      online(true);
      sync();
    });
    socket.on("disconnect", (reason) => {
      online(false);
      if (reason === "io server disconnect") sync();
    });
    socket.on("connect_error", (e) => {
      if (e.message === "Unauthorized") sync();
    });
    socket.on("presence", setPresence);
    socket.on("settings:changed", sync);
    const reload = () => refresh((n) => n + 1);
    for (const name of [
      "settlements:changed",
      "reports:changed",
      "customers:changed",
    ])
      socket.on(name, reload);
    function notification(event: MessageEvent) {
      if (!admin && event.data?.type === "open-tab") {
        const target = tabIndex(event.data.search);
        if (
          document.querySelector("dialog[open],.composer .preview") ||
          document.querySelector<HTMLInputElement>(
            ".composer input[aria-label]",
          )?.value
        ) {
          if (target === 2) mark(true);
          return;
        }
        go(target);
      }
    }
    navigator.serviceWorker?.addEventListener("message", notification);
    socket.on("orders:changed", () => {
      reloadChat((n) => n + 1);
      reload();
    });
    socket.on("inventory:changed", reload);
    socket.on("message:new", (m: Message) => {
      if (m.sender.id !== user.id) {
        if (!document.hidden) ding();
        if (
          current.current.tab !== 2 ||
          current.current.room !== (m.orderId || "")
        )
          mark(true);
      }
      reloadChat((n) => n + 1);
    });
    function resume() {
      if (!document.hidden) {
        sync();
        if (!socket.connected) socket.connect();
      }
    }
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(resume, 60000);
    return () => {
      socket.disconnect();
      navigator.serviceWorker?.removeEventListener("message", notification);
      document.removeEventListener("visibilitychange", resume);
      clearInterval(timer);
    };
  }, [token, user?.id, sync, admin, staff]);
  useEffect(() => {
    if (!config) return;
    const root = document.documentElement;
    root.style.setProperty("--brand", config.themeColor);
    const n = parseInt(config.themeColor.slice(1), 16);
    root.style.setProperty(
      "--ink",
      (n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114 > 145000
        ? "#102a29"
        : "white",
    );
    root.style.fontSize = config.fontSizeScale * 100 + "%";
    document.title = config.shopName;
  }, [config]);
  const [undo, setUndo] = useState<{ path: string; id: string; end: number }>();
  const [seconds, tick] = useState(0);
  useEffect(() => {
    if (!undo) return;
    const update = () => {
      const left = Math.ceil((undo.end - Date.now()) / 1000);
      if (left <= 0) setUndo(undefined);
      tick(left);
    };
    update();
    const timer = setInterval(update, 150);
    return () => clearInterval(timer);
  }, [undo]);
  const saving = useRef(false);
  const alertTarget =
    typeof document === "undefined"
      ? null
      : document.getElementById("sheet-alert");
  const save: Save = async (path, data, method) => {
    if (saving.current) return false;
    saving.current = true;
    lock(true);
    fail("");
    try {
      const started = Date.now();
      const result = await api<{ undoId?: string; undoUntil?: string }>(
        path,
        data,
        method,
      );
      if (result.undoId && result.undoUntil)
        setUndo({ path, id: result.undoId, end: started + 8000 });
      if (path === "messages") reloadChat((n) => n + 1);
      else refresh((n) => n + 1);
      return true;
    } catch (e) {
      fail((e as Error).message);
      sync();
      return false;
    } finally {
      saving.current = false;
      lock(false);
    }
  };
  function go(index: number, id = "") {
    if (location.search.includes("tab=")) history.replaceState(null, "", "/");

    select(index);
    setRoom(id);
    if (index === 2) mark(false);
    window.scrollTo(0, 0);
  }
  const ready = staff && config && rows && products && orders;
  return (
    <main aria-busy={busy}>
      <header>
        {admin && staff ? (
          <a href="/" aria-label="Về kho">
            <ArrowLeft />
          </a>
        ) : (
          <img src={config?.logo || "/192.png"} alt="" width="42" height="42" />
        )}
        <div className="grow">
          <b>{config?.shopName || "Ba Nàng Tiên"}</b>
          {staff ? (
            <button
              className="profile-link"
              aria-label="Tài khoản cá nhân"
              onClick={() => showProfile(true)}
            >
              <UserRound size={15} />
              <span>{user.name}</span> ·{" "}
              {connected ? "Trực tuyến" : "Đang kết nối"}
            </button>
          ) : (
            <small>{user?.name} · Quản trị viên</small>
          )}
        </div>
        {staff && !connected && <WifiOff size={18} />}
        {staff && !admin && (
          <a aria-label="Cài đặt" href="/admin/settings">
            <Settings />
          </a>
        )}
        {user && staff && <Notifications userId={user.id} />}
        <button
          aria-label="Đăng xuất"
          onClick={async () => {
            try {
              if (staff) await disablePush().catch(() => {});
            } finally {
              logout();
            }
          }}
        >
          <LogOut size={20} />
        </button>
      </header>
      {staff && profileOpen && (
        <Profile
          user={user}
          save={save}
          close={() => {
            showProfile(false);
            fail("");
          }}
        />
      )}
      {error &&
        alertTarget &&
        createPortal(<p role="alert">{error}</p>, alertTarget)}
      {error && (
        <button
          className="error"
          role="alert"
          onClick={() => {
            fail("");
            sync();
          }}
        >
          {error} · Thử lại
        </button>
      )}
      {undo && seconds > 0 && tab === 1 && (
        <aside role="status" className="undo">
          Đơn #{undo.path.slice(-6)}
          <button
            onClick={async () => {
              if (await save(undo.path + "/undo", { undoId: undo.id }))
                setUndo(undefined);
            }}
          >
            Hoàn tác · {seconds}s
          </button>
        </aside>
      )}
      {user?.role === "ADMIN" ? (
        <Accounts {...{ save, version, fail }} />
      ) : !ready ? (
        <p className="empty">Đang tải…</p>
      ) : admin ? (
        <SettingsPanel {...{ config, save, version, fail }} />
      ) : (
        <>
          {tab === 0 && (
            <Inventory {...{ rows, products, config, save, version, fail }} />
          )}
          {tab === 1 && (
            <Orders
              {...{ rows, orders, config, save, version, fail }}
              userId={user.id}
              chat={(id) => go(2, id)}
            />
          )}
          {tab === 2 && (
            <Chat
              key={room}
              room={room}
              back={() => go(1)}
              count={presence.length}
              id={user.id}
              version={chatVersion}
              {...{ fail, save }}
            />
          )}
          {tab === 3 && <Stats {...{ version, fail, save }} />}
          <nav>
            {tabs.map((Icon, i) => (
              <button
                key={i}
                aria-current={tab === i ? "page" : undefined}
                onClick={() => go(i)}
              >
                <Icon />
                {labels[i]}
                {i === 2 && unread && <i />}
              </button>
            ))}
          </nav>
        </>
      )}
    </main>
  );
}
