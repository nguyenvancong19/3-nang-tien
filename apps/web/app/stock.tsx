import { LossForm, StockActions } from "./inventory-actions";
import { Refresh } from "./data";
import { useState } from "react";
import { Plus, Search, PackageOpen } from "lucide-react";
import { Config, Product, Stock, Save, money } from "./data";
import { Sheet, NumberField, Seafood } from "./ui";
export default function Inventory({
  rows,
  products,
  version,
  fail,
  config,
  save,
}: {
  rows: Stock[];
  products: Product[];
  version: number;
  fail: Refresh["fail"];
  config: Config;
  save: Save;
}) {
  const [mode, open] = useState(""),
    [category, filter] = useState(""),
    [query, search] = useState("");
  const [selected, select] = useState("");
  const [loss, record] = useState<Stock>();
  const current = rows.find((r) => r.product.id === selected);
  const shown = rows.filter(
    (r) =>
      (!category || r.product.category === category) &&
      r.product.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="row">
        <h1>Kho hôm nay</h1>
        <button
          className="primary"
          onClick={() => open(products.length ? "Nhập hàng" : "Thêm mặt hàng")}
        >
          <Plus />
          Nhập hàng
        </button>
      </div>
      <StockActions {...{ version, fail, save }} />
      {loss && (
        <LossForm
          row={rows.find((r) => r.id === loss.id) ?? loss}
          save={save}
          close={() => record(undefined)}
        />
      )}
      <div className="search">
        <Search />
        <input
          aria-label="Tìm hải sản"
          placeholder="Tìm hải sản…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <div className="chips">
        {[
          "",
          ...new Set([
            ...config.categories,
            ...rows.map((r) => r.product.category),
          ]),
        ].map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            onClick={() => filter(c)}
          >
            {c || "Tất cả"}
          </button>
        ))}
      </div>
      <div className="panel">
        {shown.map((r) => (
          <article key={r.id}>
            <div className="row">
              <Seafood name={r.product.category} />
              <div className="grow">
                <h3>{r.product.name}</h3>
                {+r.available < +config.lowStockThreshold && (
                  <small className="warning">
                    {+r.available === 0 ? "Hết hàng" : "Sắp hết hàng"}
                  </small>
                )}
                <small>
                  {money(r.price)} / {r.product.unit}
                  {r.cost && config.showCost ? " · Vốn " + money(r.cost) : ""}
                </small>
              </div>
              <button
                aria-label={"Nhập thêm " + r.product.name}
                className="soft"
                onClick={() => {
                  select(r.product.id);
                  open("Nhập hàng");
                }}
              >
                <Plus />
              </button>
            </div>
            <div className="metrics">
              {[
                ["Đã nhập", r.received],
                ["Đang giữ", r.reserved],
                ["Còn bán", r.available],
              ].map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>
                    {v} {r.product.unit}
                  </strong>
                </div>
              ))}
            </div>
            {(+r.sold > 0 || +r.discarded > 0) && (
              <small>
                Đã bán {r.sold} · Hao hụt {r.discarded} {r.product.unit}
              </small>
            )}
            <div className="row">
              <small>
                {+r.transferredOut > 0
                  ? "Đã chuyển " + r.transferredOut + " " + r.product.unit
                  : ""}
              </small>
              <button
                className="soft"
                disabled={+r.available <= 0}
                onClick={() => record(r)}
              >
                Báo hao hụt
              </button>
            </div>
          </article>
        ))}
        {!shown.length && (
          <section className="empty">
            <PackageOpen size={44} />
            <h3>
              {rows.length
                ? "Không tìm thấy mặt hàng"
                : "Kho hôm nay còn trống"}
            </h3>
            <button className="soft" onClick={() => open("Thêm mặt hàng")}>
              + Thêm mặt hàng
            </button>
          </section>
        )}
      </div>
      {mode && (
        <Sheet title={mode} close={() => open("")}>
          {mode === "Nhập hàng" ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (
                  await save("inventory", {
                    productId: selected,
                    quantity: Number(f.get("quantity")),
                    price: Number(f.get("price")),
                    cost: Number(f.get("cost")),
                  })
                ) {
                  open("");
                  filter("");
                  search("");
                }
              }}
            >
              <label>
                Mặt hàng
                <select
                  required
                  value={selected}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Chọn mặt hàng</option>
                  {products
                    .filter((p) => p.active)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.unit}
                      </option>
                    ))}
                </select>
              </label>
              <button
                type="button"
                className="soft"
                onClick={() => open("Thêm mặt hàng")}
              >
                + Mặt hàng mới
              </button>
              <div key={selected} className="stack">
                <NumberField
                  decimal
                  label={
                    "Số lượng nhập (" +
                    (products.find((p) => p.id === selected)?.unit ||
                      "đơn vị") +
                    ")"
                  }
                  name="quantity"
                />
                <NumberField
                  label="Giá vốn (₫)"
                  name="cost"
                  initial={current?.cost}
                />
                <NumberField
                  label="Giá bán (₫)"
                  name="price"
                  initial={current?.price}
                />
              </div>
              <button className="primary">Xác nhận nhập</button>
            </form>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const p = Object.fromEntries(new FormData(e.currentTarget));
                if (await save("products", p)) {
                  select("");
                  open("Nhập hàng");
                }
              }}
            >
              <label>
                Tên mặt hàng
                <input name="name" required placeholder="Tôm sú" />
              </label>
              <label>
                Danh mục
                <select name="category" required>
                  {config.categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Đơn vị
                <select name="unit" required>
                  {config.units.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <button className="primary">Lưu mặt hàng</button>
            </form>
          )}
        </Sheet>
      )}
    </>
  );
}
