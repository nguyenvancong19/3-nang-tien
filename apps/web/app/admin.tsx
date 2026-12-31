import { AdministrativeArea } from "./delivery-map";
import { useEffect, useState } from "react";
import { Config, User, Log, Save, fields, time, useData, logout } from "./data";
import { Sheet } from "./ui";
export default function Settings({
  config,
  save,
  version,
  fail,
}: {
  config: Config;
  save: Save;
  version: number;
  fail: (s: string) => void;
}) {
  const [shopAddress, setAddress] = useState(config.shopAddress ?? "");
  const logs = useData<Log[]>("admin/logs", version, fail);

  const [scale, zoom] = useState(config.fontSizeScale);
  useEffect(() => zoom(config.fontSizeScale), [config.fontSizeScale]);
  const [bank, toggleBank] = useState(!!config.accountNo);
  useEffect(() => toggleBank(!!config.accountNo), [config.accountNo]);
  const [part, tab] = useState("Cửa hàng");
  return (
    <>
      <h1>Cài đặt hệ thống</h1>
      <div className="chips">
        {["Cửa hàng", "Lịch sử"].map((k) => (
          <button key={k} aria-pressed={part === k} onClick={() => tab(k)}>
            {k}
          </button>
        ))}
      </div>
      {part === "Cửa hàng" ? (
        <form
          key={config.updatedAt}
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const list = (name: string) =>
              Array.from(
                new Set(
                  String(f.get(name))
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              );
            await save(
              "admin/settings",
              {
                shopName: f.get("shopName"),
                shopAddress: String(f.get("shopAddress")).trim() || null,
                bankId: bank ? String(f.get("bankId")).trim() : null,
                accountNo: bank ? String(f.get("accountNo")).trim() : null,
                accountName: bank ? String(f.get("accountName")).trim() : null,
                lowStockThreshold: Number(f.get("threshold")),
                logo: f.get("logo") || null,
                themeColor: f.get("themeColor"),
                fontSizeScale: scale,
                categories: list("categories"),
                units: list("units"),
                quickNotes: list("quickNotes"),
                fields: f.getAll("fields"),
                showCost: f.has("showCost"),
              },
              "PATCH",
            );
          }}
        >
          <label>
            Tên cửa hàng
            <input name="shopName" required defaultValue={config.shopName} />
          </label>
          <label>
            Địa chỉ quán (điểm đi Google Maps)
            <input
              name="shopAddress"
              maxLength={500}
              placeholder="Số nhà, đường, phường/xã, tỉnh/thành"
              value={shopAddress}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <AdministrativeArea address={shopAddress} change={setAddress} />
          <label>
            Logo (URL HTTPS)
            <input
              type="url"
              pattern="https://.+"
              name="logo"
              defaultValue={config.logo ?? ""}
            />
          </label>
          <label>
            Màu chủ đạo
            <input
              name="themeColor"
              type="color"
              defaultValue={config.themeColor}
            />
          </label>
          <label>
            Cỡ chữ · {Math.round(scale * 100)}%
            <input
              type="range"
              min=".8"
              max="2"
              step=".05"
              value={scale}
              onChange={(e) => zoom(+e.target.value)}
            />
          </label>
          <h3>Nhận chuyển khoản</h3>
          <label className="check">
            <input
              type="checkbox"
              checked={bank}
              onChange={(e) => toggleBank(e.target.checked)}
            />
            Bật VietQR
          </label>
          {bank && (
            <>
              <label>
                Mã ngân hàng (BIN)
                <input
                  name="bankId"
                  required
                  pattern="[A-Za-z0-9]{2,20}"
                  placeholder="970436"
                  defaultValue={config.bankId ?? ""}
                />
              </label>
              <label>
                Số tài khoản
                <input
                  name="accountNo"
                  type="text"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6,19}"
                  defaultValue={config.accountNo ?? ""}
                />
              </label>
              <label>
                Chủ tài khoản
                <input
                  name="accountName"
                  maxLength={150}
                  required
                  defaultValue={config.accountName ?? ""}
                />
              </label>
            </>
          )}
          <label>
            Ngưỡng tồn thấp
            <input
              name="threshold"
              type="number"
              min="0"
              max="999999"
              required
              inputMode="decimal"
              step=".001"
              defaultValue={config.lowStockThreshold}
            />
          </label>
          <small>
            Cảnh báo khi số lượng còn bán thấp hơn mức này. Nhập 0 để tắt.
          </small>
          <h3>Danh sách bán hàng</h3>
          <small>Ngăn cách các mục bằng dấu phẩy</small>
          {(
            [
              ["categories", "Danh mục"],
              ["units", "Đơn vị"],
              ["quickNotes", "Ghi chú nhanh"],
            ] as const
          ).map(([k, title]) => (
            <label key={k}>
              {title}
              <textarea
                name={k}
                required={k !== "quickNotes"}
                defaultValue={config[k].join(", ")}
              />
            </label>
          ))}
          <label className="check">
            <input
              name="showCost"
              type="checkbox"
              defaultChecked={config.showCost}
            />
            Hiện giá vốn trong kho
          </label>
          <h3>Thông tin trên đơn</h3>
          {Object.entries(fields).map(([key, label]) => (
            <label key={key} className="check">
              <input
                type="checkbox"
                name="fields"
                value={key}
                defaultChecked={config.fields.includes(key)}
              />
              {label}
            </label>
          ))}
          <button className="primary">Lưu cài đặt</button>
        </form>
      ) : (
        <div className="panel">
          {logs?.map((l) => (
            <article key={l.id}>
              <b>
                {l.actor.name} ·{" "}
                {(
                  {
                    edit: "Sửa",
                    create: "Tạo",
                    cancel: "Hủy",
                    claim: "Nhận giao",
                    complete: "Hoàn tất",
                    delete: "Xóa",
                  } as Record<string, string>
                )[l.action] || l.action}{" "}
                #{l.orderId.slice(-6)}
              </b>
              <small>{time(l.createdAt)}</small>
              <details>
                <summary>Chi tiết thay đổi</summary>
                <pre>
                  {JSON.stringify({ trước: l.before, sau: l.after }, null, 2)}
                </pre>
              </details>
            </article>
          ))}
          {!logs?.length && <p className="empty">Chưa có lịch sử</p>}
        </div>
      )}
    </>
  );
}

export function Accounts({
  save,
  version,
  fail,
}: {
  save: Save;
  version: number;
  fail: (msg: string) => void;
}) {
  const users = useData<User[]>("admin/users", version, fail);
  const [account, set] = useState<User | null>();
  const [changing, setChanging] = useState(false);
  return (
    <>
      <h1>Quản lý tài khoản</h1>
      <div className="panel">
        {users
          ?.filter((u) => u.role === "USER")
          .map((u) => (
            <article key={u.id}>
              <b>
                {u.name} · {u.username}
                {u.locked && " (Đã khóa)"}
              </b>
              <div className="row">
                <button className="soft" onClick={() => set(u)}>
                  Sửa
                </button>
                <button
                  onClick={() =>
                    save("admin/users/" + u.id, { locked: !u.locked }, "PATCH")
                  }
                >
                  {u.locked ? "Mở khóa" : "Khóa"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Xóa tài khoản " +
                          u.username +
                          "? Người này sẽ mất quyền truy cập. Lịch sử giao dịch vẫn được giữ.",
                      )
                    ) {
                      save("admin/users/" + u.id, {}, "DELETE");
                    }
                  }}
                >
                  Xóa
                </button>
              </div>
            </article>
          ))}
      </div>
      <button
        className="primary"
        disabled={!users || users.length >= 6}
        onClick={() => set(null)}
      >
        Thêm tài khoản
      </button>
      <button className="soft" onClick={() => setChanging(true)}>
        Đổi mật khẩu admin
      </button>
      {changing && (
        <Sheet title="Đổi mật khẩu admin" close={() => setChanging(false)}>
          <PasswordForm save={save} />
        </Sheet>
      )}
      {account !== undefined && (
        <Sheet
          title={account?.name || "Thêm tài khoản"}
          close={() => set(undefined)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              if (account && !data.get("password")) data.delete("password");
              if (
                await save(
                  account ? "admin/users/" + account.id : "admin/users",
                  Object.fromEntries(data),
                  account ? "PATCH" : "POST",
                )
              )
                set(undefined);
            }}
          >
            <label>
              Họ tên
              <input name="name" defaultValue={account?.name} required />
            </label>
            <label>
              Tên đăng nhập
              <input
                name="username"
                defaultValue={account?.username}
                pattern="[a-z0-9_.\-]{2,40}"
                required
              />
            </label>
            <label>
              {account ? "Mật khẩu mới (để trống nếu giữ nguyên)" : "Mật khẩu"}
              <input
                type="password"
                required={!account}
                name="password"
                minLength={8}
                autoComplete="new-password"
              />
            </label>
            <button className="primary">Lưu tài khoản</button>
          </form>
        </Sheet>
      )}
    </>
  );
}

function PasswordForm({ save }: { save: Save }) {
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        if (await save("auth/password", Object.fromEntries(values), "PATCH"))
          logout();
      }}
    >
      <label>
        Mật khẩu hiện tại
        <input
          type="password"
          name="currentPassword"
          autoComplete="current-password"
          required
        />
      </label>
      <label>
        Mật khẩu mới
        <input
          type="password"
          name="newPassword"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
        />
      </label>
      <label>
        Xác nhận mật khẩu mới
        <input
          type="password"
          name="confirmPassword"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
        />
      </label>
      <small>
        Tối thiểu 8 ký tự, tối đa 72 byte. Bạn sẽ cần đăng nhập lại trên các
        thiết bị.
      </small>
      <button className="primary">Lưu và đăng xuất</button>
    </form>
  );
}

export function Profile({
  user,
  save,
  close,
}: {
  user: User;
  save: Save;
  close: () => void;
}) {
  const [changing, setChanging] = useState(false);
  return (
    <Sheet
      title={changing ? "Đổi mật khẩu" : "Tài khoản cá nhân"}
      close={close}
    >
      {changing ? (
        <PasswordForm save={save} />
      ) : (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name"),
              ).trim();
              if (
                name === user.name ||
                (await save("auth/me", { name }, "PATCH"))
              )
                close();
            }}
          >
            <label>
              Tên đăng nhập
              <input readOnly value={user.username} />
            </label>
            <label>
              Tên hiển thị
              <input
                name="name"
                autoComplete="name"
                defaultValue={user.name}
                maxLength={150}
                required
                pattern=".*\S.*"
                title="Nhập tên có ít nhất một ký tự ngoài khoảng trắng"
              />
            </label>
            <button className="primary">Lưu tên hiển thị</button>
          </form>
          <button className="soft" onClick={() => setChanging(true)}>
            Đổi mật khẩu
          </button>
        </>
      )}
    </Sheet>
  );
}
