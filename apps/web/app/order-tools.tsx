import { useState } from "react";
import { useData, Config, Order, time, money, Save, Refresh } from "./data";
import { Sheet } from "./ui";
import { FilePicker, Photo } from "./media";
type Bill = {
  bill: string;
  total: number;
  orderId: string;
  qrUrl: string | null;
};
export function PaymentInfo({
  order,
  version,
  fail,
  config,
  close,
  qr,
}: { order: Order; config: Config; close: () => void; qr: boolean } & Refresh) {
  const data = useData<Bill>("orders/" + order.id + "/bill", version, fail);
  const [status, set] = useState("");
  const [broken, error] = useState("");
  return (
    <Sheet title={qr ? "Thanh toán VietQR" : "Bill gửi khách"} close={close}>
      {data ? (
        <section className="stack">
          {qr ? (
            <>
              <div className="row">
                <small>Số tiền</small>
                <h2>{money(data.total)}</h2>
              </div>
              {data.qrUrl ? (
                <>
                  <b>
                    {config.bankId} · {config.accountNo}
                  </b>
                  <p>{config.accountName}</p>
                  <small>
                    Kiểm tra tên người nhận và số tiền trước khi xác nhận. Mã
                    được tải từ VietQR.
                  </small>
                  <label>
                    Nội dung chuyển khoản
                    <input
                      readOnly
                      value={order.id}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  {broken !== data.qrUrl ? (
                    <img
                      referrerPolicy="no-referrer"
                      className="qr"
                      alt={"VietQR " + data.total + " đồng cho đơn " + order.id}
                      src={data.qrUrl}
                      onError={() => error(data.qrUrl!)}
                    />
                  ) : (
                    <p role="alert">
                      Chưa tải được mã. Có thể chuyển thủ công theo thông tin
                      trên.
                    </p>
                  )}
                </>
              ) : (
                <p>
                  Chưa có mã QR. Kiểm tra thông tin ngân hàng trong Cài đặt,
                  tổng tiền và trạng thái đơn.
                </p>
              )}
            </>
          ) : (
            <>
              <pre className="bill">{data.bill}</pre>
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(data.bill);
                    set("Đã sao chép bill");
                  } catch {
                    set("Hãy chọn nội dung dưới đây và sao chép thủ công.");
                  }
                }}
              >
                Copy Bill
              </button>
              <p role="status">{status}</p>
              {status.startsWith("Hãy") && (
                <textarea
                  readOnly
                  rows={7}
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  value={data.bill}
                />
              )}
            </>
          )}
        </section>
      ) : (
        <p>Đang lấy tổng tiền…</p>
      )}
    </Sheet>
  );
}
export function AttachOrder({
  order,
  save,
  close,
}: {
  order: Order;
  save: Save;
  close: () => void;
}) {
  const [ids, set] = useState<string[]>([]),
    [busy, lock] = useState(false);
  return (
    <Sheet title={"Ảnh đơn #" + order.id.slice(-6)} close={close}>
      <div className="stack">
        <div className="media">
          {order.photoIds.map((id) => (
            <Photo key={id} id={id} />
          ))}
        </div>
        <FilePicker
          ids={ids}
          limit={12 - order.photoIds.length}
          change={set}
          busy={busy}
          lock={lock}
        />
        <button
          disabled={busy || !ids.length}
          className="primary"
          onClick={async () => {
            if (await save("orders/" + order.id + "/photos", { photoIds: ids }))
              close();
          }}
        >
          Gắn ảnh vào đơn
        </button>
      </div>
    </Sheet>
  );
}
export function Trash({
  version,
  fail,
  save,
  close,
}: Refresh & { save: Save; close: () => void }) {
  const rows = useData<Order[]>("orders/trash", version, fail);
  return (
    <Sheet title="Thùng rác" close={close}>
      <div className="stack">
        {rows?.map((o) => (
          <article key={o.id}>
            <div className="row">
              <b>
                {o.name || "Khách lẻ"} · #{o.id.slice(-6)}
              </b>
              <b>{money(o.total)}</b>
            </div>
            <small>Xóa lúc {time(o.deletedAt!)}</small>
            {o.items.map((i) => (
              <p key={i.inventoryId}>
                {i.inventory.product.name} × {i.quantity}{" "}
                {i.inventory.product.unit}
              </p>
            ))}
            <button
              className="soft"
              onClick={async () => {
                if (
                  confirm(
                    "Khôi phục đơn #" +
                      o.id.slice(-6) +
                      " về trạng thái trước khi xóa?",
                  ) &&
                  (await save("orders/" + o.id + "/restore", {}))
                )
                  close();
              }}
            >
              Khôi phục đơn
            </button>
          </article>
        ))}
        {!rows?.length && (
          <p className="empty">{rows ? "Thùng rác trống" : "Đang tải…"}</p>
        )}
      </div>
    </Sheet>
  );
}
