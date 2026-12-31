import { useState } from "react";
import { MapPin, Phone, Plus, Trash2 } from "lucide-react";
import { Config, Order, Stock, Save, money, time, fields } from "./data";
import { DeliveryMap, directions } from "./delivery-map";
import { Directory, ContactFields } from "./customers";
import { PaymentInfo, AttachOrder, Trash } from "./order-tools";
import { FilePicker } from "./media";
import { Refresh } from "./data";
import { Sheet } from "./ui";
type Props = Refresh & {
  rows: Stock[];
  orders: Order[];
  config: Config;
  save: Save;
  userId: string;
};
const states = {
  PENDING: "Chờ giao",
  DELIVERING: "Đang giao",
  COMPLETED: "Đã giao",
  CANCELLED: "Đã hủy",
};
function Editor({
  order,
  version,
  fail,
  rows,
  config,
  save,
  close,
}: Pick<Props, "rows" | "config" | "save" | "version" | "fail"> & {
  order?: Order;
  close: () => void;
}) {
  const [contact, setContact] = useState({
    phone: order?.phone ?? "",
    name: order?.name ?? "",
    address: order?.address ?? "",
  });
  const [photoIds, photos] = useState(order?.photoIds ?? []);
  const [busy, lock] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [items, set] = useState(
    () =>
      order?.items.map((i) => ({
        inventoryId: i.inventoryId,
        price: i.price,
        quantity: i.quantity,
      })) ?? [],
  );
  const [notes, note] = useState(order?.notes ?? []);
  const [habits, remember] = useState<string[]>([]);
  const [ignored, skip] = useState<string[]>([]);
  const allNotes = config.fields.includes("notes")
    ? [...new Set([...notes, ...habits.filter((n) => !ignored.includes(n))])]
    : notes;
  const total = items.reduce(
    (s, i) => s + Math.round(+i.quantity * +i.price),
    0,
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const customer = Object.fromEntries(
          ["name", "phone", "address"]
            .filter((k) => f.has(k))
            .map((k) => [k, String(f.get(k)).trim() || null]),
        );
        if (busy) return;
        const details = {
          photoIds,
          ...customer,
          ...(f.has("mapPin")
            ? { mapPin: String(f.get("mapPin")).trim() || null }
            : {}),
          ...(f.has("address")
            ? { address: String(f.get("address")).trim() || null }
            : {}),
          notes: allNotes,
          items: items.map((i) => ({
            inventoryId: i.inventoryId,
            quantity: +i.quantity,
            price: +i.price,
          })),
        };
        if (
          order
            ? await save(
                "orders/" + order.id,
                { ...details, action: "edit", updatedAt: order.updatedAt },
                "PATCH",
              )
            : await save("orders", { ...details, requestId })
        )
          close();
      }}
    >
      <ContactFields
        values={contact}
        set={setContact}
        remember={(list) => {
          remember(list);
          skip([]);
        }}
        {...{ config, version, fail }}
      />
      {config.fields.includes("address") && (
        <DeliveryMap
          address={contact.address}
          change={(address) => setContact({ ...contact, address })}
          key={contact.phone === (order?.phone ?? "") ? "original" : "changed"}
          initialPin={
            contact.phone === (order?.phone ?? "") ? (order?.mapPin ?? "") : ""
          }
        />
      )}
      <label>
        Thêm hải sản
        <select
          value=""
          onChange={(e) => {
            const row = rows.find((r) => r.id === e.target.value);
            if (row)
              set([
                ...items,
                {
                  inventoryId: row.id,
                  quantity: String(Math.min(+row.available, 1)),
                  price: row.price,
                },
              ]);
          }}
        >
          <option value="">Chọn từ kho</option>
          {rows
            .filter(
              (r) =>
                +r.available > 0 && !items.some((i) => i.inventoryId === r.id),
            )
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.product.name} · còn {r.available} {r.product.unit}
              </option>
            ))}
        </select>
      </label>
      {items.map((i, index) => {
        const stock = rows.find((r) => r.id === i.inventoryId);
        const old = order?.items.find((l) => l.inventoryId === i.inventoryId);
        const product = stock?.product ?? old!.inventory.product;
        function change(key: "quantity" | "price", value: string) {
          set(items.map((l) => (l === i ? { ...l, [key]: value } : l)));
        }
        return (
          <section key={i.inventoryId}>
            <div className="row">
              <b>{product.name}</b>
              <button
                type="button"
                aria-label="Bỏ dòng"
                onClick={() => set(items.filter((l) => l !== i))}
              >
                <Trash2 size={18} />
              </button>
            </div>
            <div className="pair">
              <label>
                Số lượng ({product.unit})
                <input
                  aria-label={"Số lượng " + (index + 1)}
                  required
                  type="number"
                  inputMode="decimal"
                  min=".001"
                  step=".001"
                  max={
                    stock
                      ? Number(
                          (
                            +stock.available + Number(old?.quantity ?? 0)
                          ).toFixed(3),
                        )
                      : undefined
                  }
                  value={i.quantity}
                  onChange={(e) => change("quantity", e.target.value)}
                />
              </label>
              <label>
                Đơn giá (₫)
                <input
                  type="number"
                  required
                  min="0"
                  inputMode="numeric"
                  value={i.price}
                  onChange={(e) => change("price", e.target.value)}
                />
              </label>
            </div>
          </section>
        );
      })}
      {allNotes.length > 30 && (
        <small role="alert">Chọn tối đa 30 ghi chú.</small>
      )}
      {config.fields.includes("notes") && (
        <div className="chips wrap">
          {Array.from(new Set([...config.quickNotes, ...notes, ...habits])).map(
            (n) => (
              <button
                key={n}
                type="button"
                aria-pressed={allNotes.includes(n)}
                onClick={() => {
                  if (habits.includes(n))
                    skip(
                      ignored.includes(n)
                        ? ignored.filter((s) => s !== n)
                        : [...ignored, n],
                    );
                  note(
                    allNotes.includes(n)
                      ? notes.filter((v) => v !== n)
                      : [...notes, n],
                  );
                }}
              >
                {n}
              </button>
            ),
          )}
        </div>
      )}
      <div className="row">
        <b>Tổng tiền</b>
        <h2>{money(total)}</h2>
      </div>
      <FilePicker ids={photoIds} change={photos} busy={busy} lock={lock} />
      <button
        className="primary sticky-save"
        disabled={busy || !items.length || allNotes.length > 30}
      >
        {order ? "Lưu thay đổi" : "Tạo đơn"}
      </button>
    </form>
  );
}
export default function Orders(props: Props) {
  const { orders, save, userId, version, fail, config } = props;
  const [status, filter] = useState(""),
    [modal, open] = useState(""),
    [chosen, choose] = useState<Order>();
  const close = () => open("");
  const shown = orders.filter((o) => !status || o.status === status);
  return (
    <>
      <div className="row">
        <h1>Đơn hàng</h1>
        <button
          className="primary"
          onClick={() => {
            choose(undefined);
            open("Lên đơn");
          }}
        >
          <Plus />
          Lên đơn
        </button>
      </div>
      <div className="row tools">
        <button className="soft" onClick={() => open("Khách quen")}>
          Khách quen
        </button>
        <button onClick={() => open("Thùng rác")}>
          <Trash2 />
          Thùng rác
        </button>
      </div>
      <div className="chips filters">
        {Object.entries({ "": "Tất cả", ...states }).map(([id, name]) => (
          <button
            key={id}
            aria-pressed={status === id}
            onClick={() => filter(id)}
          >
            {name}
          </button>
        ))}
      </div>
      {!shown.length && <p className="empty">Chưa có đơn hàng</p>}
      {shown.map((o) => {
        const pending = o.status === "PENDING",
          active = pending || o.status === "DELIVERING";
        const change = (action: string, data: object = {}) =>
          save("orders/" + o.id, { action, ...data }, "PATCH");
        return (
          <article className="panel sale" key={o.id}>
            <div className="row">
              <h2>{o.name || "Khách lẻ"}</h2>
              <b className="tag">{states[o.status]}</b>
            </div>
            <small>
              #{o.id.slice(-6)} · {time(o.createdAt)} · {o.creator.name}
            </small>
            {o.items.map((i) => (
              <div className="row" key={i.inventoryId}>
                <span>
                  {i.inventory.product.name} × {i.quantity}{" "}
                  {i.inventory.product.unit}
                </span>
                <b>{money(i.subtotal)}</b>
              </div>
            ))}
            {o.notes?.length > 0 && <p>{o.notes.join(" · ")}</p>}
            <div className="row">
              <b>Tổng</b>
              <h2>{money(o.total)}</h2>
            </div>
            {o.address && <p>{o.address}</p>}
            {o.driver && <p>Người giao · {o.driver.name}</p>}
            <div className="chips wrap actions">
              {o.phone && (
                <a href={"tel:" + o.phone}>
                  <Phone />
                  {o.phone}
                </a>
              )}
              {o.mapPin && o.address && (
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href={directions(o.address, config.shopAddress)}
                >
                  Chỉ đường theo địa chỉ
                </a>
              )}
              {(o.address || o.mapPin) && (
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href={o.mapPin || directions(o.address!, config.shopAddress)}
                >
                  <MapPin />
                  {o.mapPin ? "Mở ghim Google Maps" : "Chỉ đường"}
                </a>
              )}
              <button
                onClick={() => {
                  choose(o);
                  open("Bill");
                }}
              >
                Copy Bill
              </button>
              {o.status !== "CANCELLED" && (
                <button
                  onClick={() => {
                    choose(o);
                    open("QR");
                  }}
                >
                  Hiện mã QR
                </button>
              )}
              <button
                onClick={() => {
                  choose(o);
                  open("Ảnh");
                }}
              >
                Ảnh
                {(o.photoIds?.length ?? 0) > 0
                  ? " (" + o.photoIds.length + ")"
                  : ""}
              </button>
              {active && (
                <button
                  onClick={() => {
                    choose(o);
                    open("Cân lại / sửa đơn");
                  }}
                >
                  Cân lại / sửa
                </button>
              )}
              {active && (
                <button
                  onClick={() => {
                    choose(o);
                    open("Hủy đơn");
                  }}
                >
                  Hủy
                </button>
              )}
              {o.status !== "COMPLETED" && (
                <button
                  onClick={() => {
                    choose(o);
                    open("Xóa đơn");
                  }}
                >
                  Xóa
                </button>
              )}
            </div>
            {pending && (
              <button
                className="primary w-full"
                onClick={() => change("claim")}
              >
                Tôi đi giao đơn này
              </button>
            )}
            {o.status === "DELIVERING" && o.driver?.id === userId && (
              <div className="pair">
                {["CASH", "TRANSFER"].map((payment) => (
                  <button
                    key={payment}
                    className="primary"
                    onClick={() => {
                      if (confirm("Xác nhận đã thu " + money(o.total) + "?"))
                        change("complete", { payment });
                    }}
                  >
                    {payment === "CASH" ? "Tiền mặt" : "Chuyển khoản"}
                  </button>
                ))}
              </div>
            )}
          </article>
        );
      })}
      {modal === "Khách quen" ? (
        <Directory {...{ save, version, fail, close }} />
      ) : modal === "Thùng rác" ? (
        <Trash {...{ save, version, fail, close }} />
      ) : modal === "Bill" || modal === "QR" ? (
        <PaymentInfo
          order={chosen!}
          qr={modal === "QR"}
          {...{ config, version, fail, close }}
        />
      ) : modal === "Ảnh" ? (
        <AttachOrder order={chosen!} {...{ save, close }} />
      ) : (
        modal && (
          <Sheet title={modal} close={close}>
            {modal === "Hủy đơn" || modal === "Xóa đơn" ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const action = modal === "Hủy đơn" ? "cancel" : "delete";
                  if (
                    await save(
                      "orders/" + chosen!.id,
                      {
                        action,
                        restocked: new FormData(e.currentTarget).has("back"),
                      },
                      "PATCH",
                    )
                  )
                    close();
                }}
              >
                {chosen?.status !== "CANCELLED" && (
                  <label className="check">
                    <input name="back" type="checkbox" defaultChecked />
                    Hoàn lại vào kho bán tiếp
                  </label>
                )}
                <button className="danger">
                  {modal} #{chosen?.id.slice(-6)}
                </button>
              </form>
            ) : (
              <Editor {...props} order={chosen} close={close} />
            )}
          </Sheet>
        )
      )}
    </>
  );
}
