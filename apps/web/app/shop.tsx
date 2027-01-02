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
    [version, refresh] = useState(0),
    [connected, online] = useState(false),
    [presence, setPresence] = useState<string[]>([]),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [unread, mark] = useState(false);
  const [chatVersion, reloadChat] = useState(0);
  const [profileVersion, refreshProfile] = useState(0);
  const user = useData<User>("auth/me", profileVersion, fail);
  const [profileOpen, showProfile] = useState(false);
  const staff = user?.role === "USER";
  const [configVersion, refreshConfig] = useState(0);
  const config = useData<Config>(
    staff ? "settings" : null,
    configVersion,
    fail,
  );
  const rows = useData<Stock[]>(
    staff && !admin ? "inventory" : null,
    version,
    fail,
  );
  const [productVersion, refreshProducts] = useState(0);
  const products = useData<Product[]>(
    staff && !admin ? "products" : null,
    productVersion,
    fail,
  );
  const orders = useData<Order[]>(
    staff && !admin ? "orders" : null,
    version,
    fail,
  );
  const [statsOpened, openStats] = useState(tab === 3);
  const statsVersion = useRef(version);
  if (tab === 3) statsVersion.current = version;
  const [chatOpened, openChat] = useState(tab === 2);
  const [messages, setMessages] = useState<Message[]>();
  const receive = useCallback((m: Message) => {
    setMessages((prev) =>
      prev && !prev.some((x) => x.id === m.id)
        ? [m, ...prev].slice(0, 100)
        : prev,
    );
  }, []);
  const current = useRef(tab);
  current.current = tab;
  useEffect(() => {
    if (!staff || !chatOpened) return;
    let active = true;
    api<Message[]>("messages")
      .then((history) => {
        if (active)
          setMessages((prev) => {
            const recent =
              prev?.filter(
                (m) =>
                  !history.some((h) => h.id === m.id) &&
                  (!history.length || m.createdAt > history[0].createdAt),
              ) ?? [];
            return [...recent, ...history].slice(0, 100);
          });
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [staff, chatOpened, chatVersion]);
  const sync = useCallback(() => {
    refreshProducts((n) => n + 1);
    refreshConfig((n) => n + 1);
    refreshProfile((n) => n + 1);
    refresh((n) => n + 1);
    reloadChat((n) => n + 1);
  }, []);
  useEffect(() => {
    const reconnect = () => {
      if (!document.hidden) sync();
    };
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) reconnect();
    };
    window.addEventListener("online", reconnect);
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", restored);
    };
  }, [sync]);
  useEffect(() => {
    if (!user || !staff) return;
    const socket = io({
      auth: { token },
      transports: ["websocket", "polling"],
      tryAllTransports: true,
    });
    let retryAuth: ReturnType<typeof setTimeout> | undefined;
    let connectedOnce = false;
    const startedAt = Date.now();
    socket.on("connect", () => {
      clearTimeout(retryAuth);
      online(true);
      if (connectedOnce || Date.now() - startedAt > 5000) sync();
      connectedOnce = true;
    });
    socket.on("disconnect", (reason) => {
      online(false);
      if (reason === "io server disconnect") sync();
    });
    socket.on("connect_error", (e) => {
      if (e.message === "Unauthorized") sync();
      if (e.message === "Temporarily unavailable") {
        clearTimeout(retryAuth);
        retryAuth = setTimeout(() => {
          if (!document.hidden && !socket.connected) socket.connect();
        }, 5000);
      }
    });
    socket.on("presence", setPresence);
    socket.on("settings:changed", () => refreshConfig((n) => n + 1));
    let pending: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      if (!pending)
        pending = setTimeout(() => {
          pending = undefined;
          refresh((n) => n + 1);
        }, 100);
    };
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
            '.composer input[aria-label="Tin nhắn"]',
          )?.value
        ) {
          if (target === 2) mark(true);
          return;
        }
        go(target);
      }
    }
    navigator.serviceWorker?.addEventListener("message", notification);
    socket.on("products:changed", () => refreshProducts((n) => n + 1));
    socket.on("orders:changed", reload);
    socket.on("inventory:changed", reload);
    socket.on("message:new", (m: Message) => {
      if (m.sender.id !== user.id) {
        if (!document.hidden) ding();
        if (current.current !== 2 || document.hidden) mark(true);
      }
      receive(m);
    });
    function resume() {
      if (!document.hidden) {
        if (!socket.connected) socket.connect();
        else sync();
      }
    }
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(() => {
      if (!socket.connected) resume();
    }, 60000);
    return () => {
      clearTimeout(pending);
      clearTimeout(retryAuth);
      socket.disconnect();
      navigator.serviceWorker?.removeEventListener("message", notification);
      document.removeEventListener("visibilitychange", resume);
      clearInterval(timer);
    };
  }, [token, user?.id, sync, admin, staff, receive]);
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
      const result = await api<
        { undoId?: string; undoUntil?: string } & Partial<Message>
      >(path, data, method);
      if (result.undoId && result.undoUntil)
        setUndo({ path, id: result.undoId, end: started + 8000 });
      if (path === "messages") {
        const msg = result as Message;
        if (msg.id && msg.sender) receive(msg);
        else reloadChat((n) => n + 1);
      } else if (path === "products") refreshProducts((n) => n + 1);
      else if (path === "admin/settings") refreshConfig((n) => n + 1);
      else if (path === "auth/me") refreshProfile((n) => n + 1);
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
  function go(index: number) {
    if (location.search.includes("tab=")) history.replaceState(null, "", "/");

    select(index);
    if (index === 3) openStats(true);

    if (index === 2) {
      openChat(true);
      mark(false);
    }
    window.scrollTo(0, 0);
  }
  const ready =
    staff &&
    ((tab >= 2 && !admin) ||
      (config && (admin || (rows && (tab === 0 ? products : orders)))));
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
      {undo && seconds > 0 && tab === 1 && config && rows && orders && (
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
        <p className="empty" role="status">
          Đang kết nối cửa hàng…
        </p>
      ) : admin && config ? (
        <SettingsPanel {...{ config, save, version, fail }} />
      ) : (
        <>
          {tab === 0 && config && rows && products && (
            <Inventory {...{ rows, products, config, save, version, fail }} />
          )}
          {tab === 1 && config && rows && orders && (
            <Orders
              {...{ rows, orders, config, save, version, fail }}
              userId={user.id}
            />
          )}
          {tab === 2 && (
            <Chat
              messages={messages}
              count={presence.length}
              id={user.id}
              save={save}
            />
          )}
          {statsOpened && (
            <section hidden={tab !== 3}>
              <Stats version={statsVersion.current} {...{ fail, save }} />
            </section>
          )}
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
