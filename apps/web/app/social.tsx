import { useState, useEffect, useRef } from "react";
import { Photo, FilePicker } from "./media";
import { Settlement } from "./settlements";
import { businessDay } from "./data";
import { Send } from "lucide-react";
import { Report, Message, time, money, useData, Save } from "./data";
type Refresh = { version: number; fail: (s: string) => void };
export function Chat({
  messages,
  id,
  count,
  save,
}: {
  messages: Message[] | undefined;
  id: string;
  count: number;
  save: Save;
}) {
  const [ids, photos] = useState<string[]>([]),
    [busy, lock] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages?.[0]?.id]);
  return (
    <>
      <div className="row">
        <h1>Gia đình</h1>
        <small>{count} trực tuyến</small>
      </div>
      <div className={ids.length ? "thread pending-media" : "thread"}>
        {!messages && <p role="status">Đang tải tin nhắn…</p>}
        {messages
          ?.slice()
          .reverse()
          .map((m) => (
            <div key={m.id} className={m.sender.id === id ? "mine" : "bubble"}>
              <div className="chat-author">
                {m.sender.id !== id && (
                  <span aria-hidden="true">
                    {m.sender.name
                      .trim()
                      .split(/\s+/)
                      .pop()
                      ?.slice(0, 1)
                      .toUpperCase()}
                  </span>
                )}
                <strong>{m.sender.id === id ? "Bạn" : m.sender.name}</strong>
                <time dateTime={m.createdAt}>{time(m.createdAt)}</time>
              </div>
              {m.orderId && <small>Tin cũ · Đơn #{m.orderId.slice(-6)}</small>}
              {m.photoId && <Photo id={m.photoId} />}
              <p>{m.body}</p>
              {m.sender.id === id && <small>✓ Đã gửi</small>}
            </div>
          ))}
        {messages && !messages.length && (
          <p className="empty">Chưa có tin nhắn</p>
        )}
        <div ref={end} />
      </div>
      <form
        className="composer"
        onSubmit={async (e) => {
          e.preventDefault();
          const input = e.currentTarget.querySelector<HTMLInputElement>(
            '[aria-label="Tin nhắn"]',
          )!;
          if (busy) return;
          const body = input.value.trim();
          if (
            (body || ids.length > 0) &&
            (await save("messages", {
              body,
              photoId: ids[0],
            }))
          ) {
            if (input.value.trim() === body) input.value = "";
            photos([]);
          }
        }}
      >
        <FilePicker
          ids={ids}
          change={photos}
          limit={1}
          busy={busy}
          lock={lock}
        />
        <input maxLength={2000} placeholder="Nhắn tin…" aria-label="Tin nhắn" />
        <button className="primary" disabled={busy} aria-label="Gửi">
          <Send />
        </button>
      </form>
    </>
  );
}
export function Stats({ version, fail, save }: Refresh & { save: Save }) {
  const [period, select] = useState("today");
  const [day, pickDay] = useState(businessDay());
  const report = useData<Report>("reports?period=" + period, version, fail);
  return (
    <>
      <h1>Thống kê</h1>
      <div className="chips filters">
        {Object.entries({
          today: "Hôm nay",
          yesterday: "Hôm qua",
          week: "Tuần này",
          month: "Tháng này",
        }).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={period === key}
            onClick={() => select(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {(period === "week" || period === "month") && (
        <label>
          Ngày đối soát
          <input
            type="date"
            max={businessDay()}
            value={day}
            onChange={(e) => pickDay(e.target.value)}
          />
        </label>
      )}
      {(period === "today" || period === "yesterday" || day) && (
        <Settlement
          key={period + day}
          {...{ save, version, fail }}
          day={
            period === "today"
              ? businessDay()
              : period === "yesterday"
                ? businessDay(-1)
                : day
          }
        />
      )}
      {report && (
        <>
          <section className="hero">
            <span>Thực thu</span>
            <h1>{money(report.collected)}</h1>
            <div className="row">
              Tiền mặt <b>{money(report.cash)}</b>
            </div>
            <div className="row">
              Chuyển khoản <b>{money(report.transfer)}</b>
            </div>
          </section>
          <div className="pair">
            {[
              ["Tổng đơn", report.total],
              ["Lãi gộp", report.grossProfit],
            ].map(([key, v]) => (
              <section className="panel" key={key}>
                <small>{key}</small>
                <h3>{money(v)}</h3>
              </section>
            ))}
          </div>
          <section className="panel">
            <h2>Đã thu theo người giao</h2>
            {report.drivers.map((d) => (
              <div className="row" key={d.id}>
                <b>{d.name}</b>
                <small>
                  Tiền mặt {money(d.cash)} · Chuyển khoản {money(d.transfer)}
                  <br />
                  Chưa nộp {money(d.pendingCash)} · Chưa đối soát chuyển khoản{" "}
                  {money(d.pendingTransfer)}
                </small>
              </div>
            ))}
            {!report.drivers.length && <small>Chưa có khoản thu</small>}
          </section>
        </>
      )}
    </>
  );
}
