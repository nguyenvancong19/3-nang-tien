import { useState } from "react";
import { History, ArrowRightLeft } from "lucide-react";
import { Sheet } from "./ui";
import {
  Stock,
  Person,
  Product,
  Refresh,
  Save,
  businessDay,
  time,
  useData,
  money,
} from "./data";
const reasons = {
  DEAD: "Ngộp / chết",
  WEIGHT: "Rớt cân",
  FAMILY: "Gia đình ăn",
  OTHER: "Khác",
};
type Loss = {
  id: string;
  actor: Person;
  inventory: { product: Product };
  reason: keyof typeof reasons;
  quantity: string;
  note: string | null;
  createdAt: string;
};
type Transfer = {
  id: string;
  sourceId: string;
  source: { product: Product };
  actor: Person;
  quantity: string;
  price: string;
  createdAt: string;
};
type ActionProps = Refresh & { save: Save; close: () => void };
export function LossForm({
  row,
  save,
  close,
}: {
  row: Stock;
  save: Save;
  close: () => void;
}) {
  const [reason, choose] = useState<keyof typeof reasons>("DEAD");
  return (
    <Sheet title="Báo hao hụt" close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (
            await save("inventory/" + row.id + "/shrinkage", {
              quantity: Number(f.get("quantity")),
              reason,
              note: String(f.get("note")).trim() || null,
            })
          )
            close();
        }}
      >
        <div>
          <h3>{row.product.name}</h3>
          <small>
            Còn bán {row.available} {row.product.unit}
          </small>
        </div>
        <label>
          Số lượng hao hụt ({row.product.unit})
          <input
            autoFocus
            name="quantity"
            type="number"
            inputMode="decimal"
            required
            min=".001"
            max={row.available}
            step=".001"
            placeholder="0"
          />
        </label>
        <div className="chips filters">
          {(Object.keys(reasons) as (keyof typeof reasons)[]).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={reason === k}
              onClick={() => choose(k)}
            >
              {reasons[k]}
            </button>
          ))}
        </div>
        <label>
          Ghi chú
          <textarea
            name="note"
            maxLength={150}
            placeholder="Ghi thêm nếu cần"
          />
        </label>
        <button className="primary">Xác nhận hao hụt</button>
      </form>
    </Sheet>
  );
}
export function StockActions({
  save,
  version,
  fail,
}: Omit<ActionProps, "close">) {
  const [mode, open] = useState("");
  const close = () => open("");
  return (
    <>
      <div className="row tools">
        <button className="soft" onClick={() => open("Chuyển tồn từ hôm qua")}>
          <ArrowRightLeft />
          Chuyển tồn
        </button>
        <button onClick={() => open("Nhật ký kho")}>
          <History />
          Nhật ký kho
        </button>
      </div>
      {mode && (
        <Sheet title={mode} close={close}>
          {mode === "Nhật ký kho" ? (
            <Ledger {...{ version, fail }} />
          ) : (
            <Carry {...{ version, fail, save, close }} />
          )}
        </Sheet>
      )}
    </>
  );
}
function Carry({ save, version, fail, close }: ActionProps) {
  const date = businessDay(-1);
  const previous = useData<Stock[]>("inventory?day=" + date, version, fail);
  const transfers = useData<Transfer[]>("inventory/transfers", version, fail);
  const [selected, set] = useState<string[]>([]);
  if (!previous || !transfers) return <p>Đang kiểm kho…</p>;
  const rows = previous.filter(
    (r) => +r.available > 0 && !transfers.some((t) => t.sourceId === r.id),
  );
  const picked = rows.filter((r) => selected.includes(r.id));
  if (!rows.length)
    return <p className="empty">Không còn hàng hôm qua để chuyển.</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const items = picked.map((r) => ({
          sourceId: r.id,
          quantity: Number(f.get("qty" + r.id)),
          price: Number(f.get("price" + r.id)),
        }));
        if (items.length && (await save("inventory/transfers", { items })))
          close();
      }}
    >
      <small>
        Chọn hàng còn tươi. Kiểm tra cân và giá bán hôm nay trước khi chuyển.
        Mỗi mặt hàng chuyển một lần.
      </small>
      {rows.map((r) => (
        <section className="stack" key={r.id}>
          <label className="check">
            <input
              type="checkbox"
              checked={selected.includes(r.id)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...selected, r.id]
                    : selected.filter((i) => i !== r.id),
                )
              }
            />
            {r.product.name} · {r.available} {r.product.unit}
          </label>
          {selected.includes(r.id) && (
            <div className="pair">
              <label>
                Thực chuyển ({r.product.unit})
                <input
                  type="number"
                  inputMode="decimal"
                  min=".001"
                  step=".001"
                  max={r.available}
                  required
                  defaultValue={r.available}
                  name={"qty" + r.id}
                />
              </label>
              <label>
                Giá bán mới (₫)
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  defaultValue={r.price}
                  required
                  name={"price" + r.id}
                />
              </label>
            </div>
          )}
        </section>
      ))}
      <button className="primary" disabled={!picked.length}>
        Chuyển {picked.length} mặt hàng sang hôm nay
      </button>
    </form>
  );
}
function Ledger({ version, fail }: Refresh) {
  const [date, set] = useState(businessDay());
  const losses = useData<Loss[]>(
    date ? "inventory/shrinkages?day=" + date : null,
    version,
    fail,
  );
  const transfers = useData<Transfer[]>(
    date ? "inventory/transfers?day=" + date : null,
    version,
    fail,
  );
  return (
    <section className="stack">
      <label>
        Ngày ghi nhận
        <input
          type="date"
          value={date}
          max={businessDay()}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <h3>Hao hụt</h3>
      {losses?.map((l) => (
        <article key={l.id}>
          <b>
            {l.inventory.product.name} · {l.quantity} {l.inventory.product.unit}
          </b>
          <p>
            {reasons[l.reason]}
            {l.note ? " · " + l.note : ""}
          </p>
          <small>
            {l.actor.name} · {time(l.createdAt)}
          </small>
        </article>
      ))}
      {losses?.length === 0 && <small>Không có hao hụt</small>}
      <h3>Đã chuyển vào kho</h3>
      {transfers?.map((t) => (
        <article key={t.id}>
          <b>
            {t.source.product.name} · {t.quantity} {t.source.product.unit}
          </b>
          <small>
            {money(t.price)} / {t.source.product.unit} · {t.actor.name} ·{" "}
            {time(t.createdAt)}
          </small>
        </article>
      ))}
      {transfers?.length === 0 && <small>Chưa chuyển tồn</small>}
    </section>
  );
}
