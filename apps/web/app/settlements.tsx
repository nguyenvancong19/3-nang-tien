import { useState } from "react";
import {
  Refresh,
  Save,
  Person,
  money,
  businessDay,
  time,
  useData,
} from "./data";
import { Sheet } from "./ui";
type Group = {
  driver: Person;
  cash: number;
  transfer: number;
  orderIds: string[];
};
type Receipt = {
  id: string;
  actor: Person;
  driver: Person;
  cash: string;
  transfer: string;
  orders: { id: string }[];
  settledAt: string;
};
type Summary = { pending: Group[]; history: Receipt[] };
export function Settlement({
  save,
  fail,
  version,
  day,
}: { save: Save; day: string } & Refresh) {
  const result = useData<Summary>("settlements?day=" + day, version, fail);
  const [selected, set] = useState<Group>();
  const changed =
    selected &&
    result &&
    !result.pending.some(
      (g) =>
        g.driver.id === selected.driver.id &&
        selected.orderIds.every((id) => g.orderIds.includes(id)),
    );
  if (!result) return <small>Đang đối soát…</small>;
  const remaining = result.pending.reduce((sum, g) => sum + g.cash, 0);
  return (
    <section className="panel">
      <h2>Đối soát {day === businessDay() ? "hôm nay" : "hôm qua"}</h2>
      <div className="row">
        Tiền mặt chưa nộp <b>{money(remaining)}</b>
      </div>
      {result.pending.map((g) => (
        <article key={g.driver.id}>
          <div className="row">
            <h3>{g.driver.name}</h3>
            <small>{g.orderIds.length} đơn</small>
          </div>
          <div className="row">
            Tiền mặt<b>{money(g.cash)}</b>
          </div>
          <div className="row">
            Chuyển khoản<b>{money(g.transfer)}</b>
          </div>
          <button className="soft" onClick={() => set(g)}>
            Đã nộp quỹ
          </button>
        </article>
      ))}
      {!result.pending.length && <small>Không còn đơn cần đối soát</small>}
      {result.history.length > 0 && (
        <details>
          <summary>Lịch sử nộp quỹ ({result.history.length})</summary>
          {result.history.map((h) => (
            <article key={h.id}>
              <b>
                {h.driver.name} · {h.orders.length} đơn
              </b>
              <p>
                Tiền mặt {money(h.cash)} · Chuyển khoản {money(h.transfer)}
              </p>
              <small>
                {h.actor.name} xác nhận · {time(h.settledAt)}
              </small>
              <small>
                {h.orders.map((o) => "#" + o.id.slice(-6)).join(", ")}
              </small>
            </article>
          ))}
        </details>
      )}
      {selected && (
        <Sheet title="Xác nhận nộp quỹ" close={() => set(undefined)}>
          <div className="stack">
            <h3>
              {selected.driver.name} · {selected.orderIds.length} đơn
            </h3>
            <div className="row">
              Tiền mặt thực nhận<b>{money(selected.cash)}</b>
            </div>
            <div className="row">
              Đã chuyển khoản<b>{money(selected.transfer)}</b>
            </div>
            <p>
              {selected.orderIds.map((id) => "#" + id.slice(-6)).join(", ")}
            </p>
            {changed && (
              <p role="alert">
                Danh sách đã được chốt trên máy khác. Đóng và kiểm tra lại.
              </p>
            )}
            <button
              disabled={changed}
              className="primary"
              onClick={async () => {
                if (
                  await save("settlements", {
                    day,
                    driverId: selected.driver.id,
                    orderIds: selected.orderIds,
                  })
                )
                  set(undefined);
              }}
            >
              Xác nhận đã nộp
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
