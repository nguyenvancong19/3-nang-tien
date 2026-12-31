import { useState } from "react";

// Province Open API v2, snapshot loaded only when the address picker is opened.
// https://provinces.open-api.vn/api/v2/?depth=2
type Units = Record<string, string[]>;
let list: Promise<Units> | undefined;
function loadUnits() {
  return (list ??= fetch("/vn-wards.json")
    .then((response) => {
      if (!response.ok) throw Error();
      return response.json();
    })
    .catch((e) => {
      list = undefined;
      throw e;
    }));
}
export function directions(destination: string, origin?: string | null) {
  const params = new URLSearchParams({ api: "1", destination });
  if (origin) params.set("origin", origin);
  return "https://www.google.com/maps/dir/?" + params;
}
export function AdministrativeArea({
  address,
  change,
}: {
  address: string;
  change: (address: string) => void;
}) {
  const [units, set] = useState<Units>();
  const [province, select] = useState("");
  const [warning, warn] = useState("");
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !units) {
          warn("");
          loadUnits()
            .then(set)
            .catch(() =>
              warn(
                "Chưa tải được danh sách. Bạn vẫn có thể nhập địa chỉ trực tiếp.",
              ),
            );
        }
      }}
    >
      <summary>Thêm phường/xã và tỉnh/thành</summary>
      {warning || !units ? (
        <small>{warning || "Đang tải địa danh…"}</small>
      ) : (
        <>
          <label>
            Tỉnh/thành phố
            <select value={province} onChange={(e) => select(e.target.value)}>
              <option value="">Chọn tỉnh/thành phố</option>
              {Object.keys(units).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Phường/xã, đặc khu
            <select
              disabled={!province}
              value=""
              onChange={(e) => {
                const ward = e.target.value;
                if (!ward) return;
                const parts = address
                  .split(",")
                  .map((a) => a.trim())
                  .filter(Boolean);
                const lower = (s: string) => s.toLocaleLowerCase("vi");
                const extra = [ward, province].filter(
                  (a) => !parts.some((s) => lower(s) === lower(a)),
                );
                const next = [address.trim(), ...extra]
                  .filter(Boolean)
                  .join(", ");
                if (next.length > 500) {
                  warn("Địa chỉ vượt quá 500 ký tự.");
                  return;
                }
                change(next);
                e.currentTarget.closest("details")?.removeAttribute("open");
              }}
            >
              <option value="">Chọn để thêm vào địa chỉ</option>
              {units[province]?.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
        </>
      )}
    </details>
  );
}
export function DeliveryMap({
  address,
  initialPin,
  change,
}: {
  address: string;
  initialPin: string;
  change: (address: string) => void;
}) {
  return (
    <div className="delivery-map">
      <AdministrativeArea address={address} change={change} />
      {address.trim() && (
        <a
          href={
            "https://www.google.com/maps/search/?api=1&query=" +
            encodeURIComponent(address.trim())
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          Kiểm tra trên Google Maps ↗
        </a>
      )}
      <label>
        Ghim Google Maps của khách (tùy chọn)
        <input
          name="mapPin"
          type="url"
          maxLength={2048}
          placeholder="https://maps.app.goo.gl/…"
          defaultValue={initialPin}
        />
      </label>
      <small>
        Nếu địa chỉ khó tìm, dán liên kết chia sẻ từ Google Maps. Khi giao hàng,
        app sẽ ưu tiên ghim này.
      </small>
    </div>
  );
}
