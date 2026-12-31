import { useEffect, useState } from "react";
import { Save, Refresh, useData, Config, fields } from "./data";
import { Sheet } from "./ui";
type Contact = { name: string; phone: string; address: string };
type Customer = {
  id: string;
  name: string | null;
  address: string | null;
  phone: string;
  notes: string[];
};
export function phoneKey(s: string) {
  return s.replace(/[^0-9]/g, "").replace(/^84(?=\d{9,10}$)/, "0");
}
function useCustomers(query: string, { version, fail }: Refresh) {
  const [term, set] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => set(query), 220);
    return () => clearTimeout(timer);
  }, [query]);
  return useData<Customer[]>(
    query === term ? "customers?q=" + encodeURIComponent(term.trim()) : null,
    version,
    fail,
  );
}
export function ContactFields({
  values,
  set,
  remember,
  config,
  version,
  fail,
}: {
  values: Contact;
  set: (c: Contact) => void;
  remember: (notes: string[]) => void;
  config: Config;
} & Refresh) {
  const [active, focus] = useState<keyof Contact>();
  const [selected, choose] = useState<Customer>();
  const query = active ? values[active] : "";
  const rows = useCustomers(query, { version, fail });
  function pick(c: Customer) {
    choose(c);
    remember(c.notes);
    focus(undefined);
    set({ name: c.name ?? "", phone: c.phone, address: c.address ?? "" });
  }
  useEffect(() => {
    if (active !== "phone" || !rows) return;
    const match = rows.find((c) => c.phone === phoneKey(query));
    if (match) pick(match);
  }, [rows, active, query]);
  return (
    <>
      {(["name", "phone", "address"] as const).map(
        (k) =>
          config.fields.includes(k) && (
            <div key={k}>
              <label>
                {fields[k]}
                <input
                  autoComplete="off"
                  type={k === "phone" ? "tel" : "text"}
                  name={k}
                  value={values[k]}
                  onChange={(e) => {
                    const v = e.target.value;
                    set({ ...values, [k]: v });
                    if (k === "phone" && selected) {
                      choose(undefined);
                      remember([]);
                      set({ phone: v, name: "", address: "" });
                    }
                    focus(k);
                  }}
                  onFocus={() => {
                    if (k !== "address" && !selected) focus(k);
                  }}
                />
              </label>
              {active === k && k !== "address" && !!rows?.length && (
                <div className="suggestions">
                  {rows.slice(0, 4).map((c) => (
                    <button key={c.id} type="button" onClick={() => pick(c)}>
                      <b>{c.name || c.phone}</b>
                      <small>
                        {c.phone} · {c.address}
                      </small>
                    </button>
                  ))}
                  <button type="button" onClick={() => focus(undefined)}>
                    Đóng gợi ý
                  </button>
                </div>
              )}
            </div>
          ),
      )}
      {selected?.notes.length ? (
        <p className="hint">Khách quen · {selected.notes.join(" · ")}</p>
      ) : null}
    </>
  );
}
export function Directory({
  save,
  version,
  fail,
  close,
}: { save: Save; close: () => void } & Refresh) {
  const [query, search] = useState("");
  const rows = useCustomers(query, { version, fail });
  const [editing, edit] = useState<Customer | null>();
  return (
    <Sheet title="Khách quen" close={close}>
      {editing === undefined ? (
        <div className="stack">
          <input
            value={query}
            placeholder="Tên hoặc số điện thoại"
            aria-label="Tìm khách"
            onChange={(e) => search(e.target.value)}
          />
          <button className="soft" onClick={() => edit(null)}>
            + Thêm khách
          </button>
          {rows?.map((c) => (
            <article key={c.id}>
              <div className="row">
                <h3>{c.name || "Chưa có tên"}</h3>
                <button onClick={() => edit(c)}>Sửa</button>
              </div>
              <a href={"tel:" + c.phone}>{c.phone}</a>
              <p>{c.address}</p>
              <small>{c.notes.join(" · ")}</small>
            </article>
          ))}
          {rows?.length === 0 && <p>Chưa có khách phù hợp.</p>}
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const phone = phoneKey(String(f.get("phone")));
            const notes = String(f.get("notes"))
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean);
            if (
              await save("customers", {
                phone,
                name: f.get("name") || null,
                address: f.get("address") || null,
                notes,
              })
            ) {
              edit(undefined);
              search(phone);
            }
          }}
        >
          <label>
            Điện thoại
            <input
              name="phone"
              required
              type="tel"
              readOnly={!!editing}
              defaultValue={editing?.phone}
              placeholder="0901234567"
            />
          </label>
          <label>
            Tên khách
            <input name="name" defaultValue={editing?.name ?? ""} />
          </label>
          <label>
            Địa chỉ
            <input name="address" defaultValue={editing?.address ?? ""} />
          </label>
          <label>
            Thói quen của khách
            <textarea
              maxLength={150}
              name="notes"
              defaultValue={editing?.notes.join("\n")}
              placeholder="Mỗi dòng một ghi chú"
            />
          </label>
          <button className="primary">Lưu khách</button>
          <button type="button" onClick={() => edit(undefined)}>
            Về danh bạ
          </button>
        </form>
      )}
    </Sheet>
  );
}
