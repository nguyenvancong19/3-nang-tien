async (page) => {
  const url = "http://localhost:3201";
  const a = page;
  const b = await a
    .context()
    .browser()
    .newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
  const errors = [];
  const steps = [];
  const click = (p, t) => p.getByText(t, { exact: true }).last().click();
  const fill = (p, n, v) => p.locator("[name=" + n + "]").fill(v);
  const show = (p, t) => p.getByText(t, { exact: true }).first().waitFor();
  const close = (p) =>
    p.locator('dialog[open] button[aria-label="Đóng"]').last().click();
  const shot = async (p, k) => {
    await p.waitForTimeout(240);
    const layout = await p.evaluate(() => [
      innerWidth,
      innerHeight,
      document.documentElement.scrollWidth,
      ...Array.from(document.querySelectorAll("dialog[open]")).map(
        (d) => d.scrollWidth - d.clientWidth,
      ),
    ]);
    if (
      layout[0] !== 390 ||
      layout[1] !== 844 ||
      layout[2] > 390 ||
      layout.slice(3).some((n) => n > 1)
    )
      throw Error("Overflow " + k + " " + layout);
    await p.screenshot({ path: "OUTDIR/" + k + ".png" });
    steps.push(k);
  };
  const upload = async (p) => {
    await p.evaluate(() => {
      const send = window.fetch;
      window.fetch = (r, i) => {
        if (i?.body instanceof FormData && i.body.has("file"))
          window.size = i.body.get("file").size;
        return send(r, i);
      };
    });
    const file = await p.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 768;
      const c = canvas.getContext("2d");
      const pixels = c.createImageData(1024, 768);
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] = Math.random() * 120;
        pixels.data[i + 1] = 145 + Math.random() * 100;
        pixels.data[i + 2] = 130 + Math.random() * 100;
        pixels.data[i + 3] = 255;
      }
      c.putImageData(pixels, 0, 0);
      c.fillStyle = "#fff";
      c.fillRect(130, 220, 760, 300);
      c.fillStyle = "#006760";
      c.font = "bold 66px Arial";
      c.fillText("HẢI SẢN", 200, 350);
      c.fillText("ĐÃ NHẬN", 200, 445);
      return canvas.toDataURL().split(",")[1];
    });
    if (file.length < 400000) throw Error("image fixture too small");
    const sent = p.waitForResponse(
      (r) => r.url().endsWith("/api/photos") && r.request().method() === "POST",
    );
    await p
      .locator('input[aria-label="Chọn ảnh"]')
      .setInputFiles({
        name: "tom.png",
        mimeType: "image/png",
        buffer: Buffer.from(file, "base64"),
      });
    const res = await sent;
    const size = await p.evaluate(() => window.size);
    if (!size || size >= 300000 || !res.ok())
      throw Error("photo " + size + " " + res.status());
    await p.locator(".preview img").waitFor();
    return size;
  };
  try {
    for (const p of [a, b]) {
      p.setDefaultTimeout(5000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("response", (r) => {
        if (r.status() >= 400)
          errors.push(r.url().split("/api/").pop() + " " + r.status());
      });
      await p.addInitScript(() => (window.confirm = () => true));
      await p.goto(url);
      await fill(p, "username", p === a ? "admin" : "minh");
      await fill(p, "password", "isolated-password");
      await click(p, "Đăng nhập");
      await p.getByText(/Trực tuyến/).waitFor();
    }
    await a.getByLabel("Cài đặt", { exact: true }).click();
    await fill(a, "threshold", "4");
    if (!(await a.locator("[name=bankId]").count()))
      await click(a, "Bật VietQR");
    await fill(a, "bankId", "970436");
    await fill(a, "accountNo", "123456789");
    await fill(a, "accountName", "NGUYEN VAN A");
    await a.locator("[name=threshold]").scrollIntoViewIfNeeded();
    await shot(a, "01-admin");
    await click(a, "Lưu cài đặt");
    await b
      .getByText(/Sắp hết hàng/)
      .first()
      .waitFor();
    await a.goto(url);
    await a.getByText(/Trực tuyến/).waitFor();
    await click(a, "Chuyển tồn");
    await a.locator("dialog input[type=checkbox]").check();
    await a.locator("dialog input[type=number]").first().fill("3.5");
    await a.locator("dialog input[type=number]").last().fill("280000");
    await shot(a, "02-transfer");
    await a.locator("dialog .primary").click();
    await show(b, "3.5 kg");
    const row = a.locator("article").filter({ hasText: "Tôm sú" });
    await row.locator("button").last().click();
    await fill(a, "quantity", "0.5");
    await a.locator("dialog .chips button").nth(1).click();
    await fill(a, "note", "Cân lại cuối buổi");
    await shot(a, "03-loss");
    await a.locator("dialog .primary").click();
    await show(b, "7.5 kg");
    await shot(b, "04-stock");
    await click(a, "Nhật ký kho");
    await a.getByText(/Cân lại cuối buổi/).waitFor();
    await shot(a, "05-history");
    await close(a);
    await click(a, "Đơn hàng");
    await click(a, "Khách quen");
    await a.getByText("Chị Lan").first().waitFor();
    await shot(a, "06-directory");
    await close(a);
    await click(a, "Lên đơn");
    await fill(a, "phone", "0901234567");
    await a.waitForFunction(() =>
      document.querySelector("[name=address]")?.value.includes("Huế"),
    );
    if ((await a.locator("[name=name]").inputValue()) !== "Chị Lan")
      throw Error("contact name");
    await a
      .locator("dialog select")
      .selectOption({
        value: await a
          .locator("dialog option")
          .filter({ hasText: "Tôm sú" })
          .getAttribute("value"),
      });
    await a.locator("dialog input[type=number]").first().fill("0.5");
    await shot(a, "07-customer");
    await click(a, "Tạo đơn");
    await a.locator("dialog").waitFor({ state: "hidden" });
    await show(b, "7 kg");
    const order = a.locator("article").filter({ hasText: "Chị Lan" }).first();
    await order.getByText("Copy Bill").click();
    await a.locator("pre").waitFor();
    await shot(a, "08-bill");
    await a
      .context()
      .grantPermissions(["clipboard-write", "clipboard-read"], { origin: url });
    await a.locator("dialog .primary").click();
    if (
      !(await a.evaluate(() => navigator.clipboard.readText())).includes(
        "105.000",
      )
    )
      throw Error("clipboard");
    await close(a);
    let src = "";
    await a.route("https://img.vietqr.io/**", (route) => {
      src = route.request().url();
      return route.abort();
    });
    await order.getByText("Hiện mã QR").click();
    const id = await a.locator("dialog input[readonly]").inputValue();
    await a.locator("dialog [role=alert]").waitFor();
    if (
      !src.includes("970436-123456789") ||
      !src.includes("addInfo=" + id) ||
      !src.includes("amount=105000")
    )
      throw Error("QR amount or content");
    await shot(a, "09-qr-offline");
    await close(a);
    await order.getByText("Ảnh", { exact: true }).click();
    const size = await upload(a);
    await shot(a, "10-photo");
    await a.locator("dialog .primary").click();
    await a.locator("dialog").waitFor({ state: "hidden" });
    await order.getByText(/Ảnh \(1\)/).waitFor();
    await order.getByText("Hủy", { exact: true }).click();
    await a.locator("dialog .danger").click();
    await show(b, "7.5 kg");
    await shot(a, "11-undo");
    await a.locator(".undo button").click();
    await show(b, "7 kg");
    await order.getByText("Xóa", { exact: true }).click();
    await a.locator("dialog .danger").click();
    await show(b, "7.5 kg");
    await click(a, "Thùng rác");
    await a.locator("dialog article").first().waitFor();
    await shot(a, "12-trash");
    await a.locator("dialog article button").first().click();
    await show(b, "7 kg");
    await click(b, "Đơn hàng");
    const driver = b.locator("article").filter({ hasText: "Chị Lan" }).first();
    await driver.getByText("Tôi đi giao đơn này").click();
    await driver.getByText("Tiền mặt").click();
    await driver.getByText("Đã giao", { exact: true }).waitFor();
    await click(b, "Thống kê");
    await click(a, "Thống kê");
    await show(a, "Đã nộp quỹ");
    await shot(a, "13-settlements");
    await click(a, "Đã nộp quỹ");
    await click(a, "Xác nhận đã nộp");
    await b.getByText(/Lịch sử nộp quỹ/).waitFor();
    await b.locator("summary").first().click();
    await shot(b, "14-settled");
    for (const p of [a, b]) await click(p, "Chat");
    const chatSize = await upload(a);
    await a.locator('.composer button[aria-label="Gửi"]').click();
    await b.locator(".thread img").waitFor();
    await shot(b, "15-chat");
    await a.locator('header [aria-label="Thông báo"]').click();
    await a.getByText("Bật thông báo", { exact: true }).waitFor();
    await shot(a, "16-push");
    await a.context().grantPermissions(["notifications"], { origin: url });
    await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await a
      .context()
      .grantPermissions(
        ["notifications", "clipboard-read", "clipboard-write"],
        { origin: url },
      );
    await a.evaluate(() => {
      let sub;
      Notification.requestPermission = async () => "granted";
      PushManager.prototype.getSubscription = async () => sub;
      PushManager.prototype.subscribe = async (options) => {
        if (
          !options.userVisibleOnly ||
          options.applicationServerKey.length !== 65
        )
          throw Error("key");
        const encode = (arr) =>
          btoa(String.fromCharCode(...arr))
            .replaceAll("+", "-")
            .replaceAll("/", "_")
            .replaceAll("=", "");
        const key = await crypto.subtle.generateKey(
          { name: "ECDH", namedCurve: "P-256" },
          true,
          ["deriveBits"],
        );
        const p256dh = encode(
          new Uint8Array(await crypto.subtle.exportKey("raw", key.publicKey)),
        );
        const auth = encode(crypto.getRandomValues(new Uint8Array(16)));
        const endpoint =
          "https://fcm.googleapis.com/fcm/send/mobile-e2e-isolated";
        sub = {
          endpoint,
          options,
          unsubscribe: async () => {
            sub = null;
            return true;
          },
          toJSON() {
            return { endpoint, keys: { auth, p256dh } };
          },
        };
        return sub;
      };
    });
    const startPush = a.waitForResponse(
      (r) =>
        r.url().endsWith("/push/subscriptions") &&
        r.request().method() === "POST",
    );
    await click(a, "Bật thông báo");
    if (!(await startPush).ok()) throw Error("push register");
    await show(a, "Tắt thông báo");
    const stopPush = a.waitForResponse(
      (r) =>
        r.url().endsWith("/push/subscriptions") &&
        r.request().method() === "DELETE",
    );
    await click(a, "Tắt thông báo");
    if (!(await stopPush).ok()) throw Error("push delete");
    await show(a, "Bật thông báo");
    await close(a);
    await a.reload();
    await a.getByText(/Trực tuyến/).waitFor();
    const worker = a.context().serviceWorkers()[0];
    await worker.evaluate(async () => {
      for (const kind of ["stock", "order", "chat"]) {
        self.dispatchEvent(
          new PushEvent("push", {
            data: JSON.stringify({
              kind,
              title: "Hàng mới",
              body: "Thử " + kind,
            }),
          }),
        );
      }
    });
    await a.waitForTimeout(450);
    for (const [kind, heading] of [
      ["order", "Đơn hàng"],
      ["stock", "Kho hôm nay"],
      ["chat", "Gia đình"],
    ]) {
      await worker.evaluate(async (kind) => {
        const notification = (await self.registration.getNotifications()).find(
          (n) => n.data.kind === kind,
        );
        if (!notification) throw Error("Missing " + kind);
        self.dispatchEvent(
          new NotificationEvent("notificationclick", { notification }),
        );
      }, kind);
      await a.locator("h1").filter({ hasText: heading }).waitFor();
      steps.push("worker-" + kind);
    }
    if (errors.length) throw Error(errors.join());

    return "PASSED " + JSON.stringify({ size, chatSize, steps, errors });
  } catch (e) {
    await a.screenshot({ path: "OUTDIR/problem.png" });
    return (
      e.message.slice(0, 280) +
      " " +
      JSON.stringify(steps) +
      " " +
      errors.join().slice(0, 140) +
      " " +
      (await a.innerText("body")).slice(-190)
    );
  } finally {
    await b.close();
  }
};
