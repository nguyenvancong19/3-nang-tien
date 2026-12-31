async (page) => {
  const url = "http://localhost:3000";
  if (!(await page.context().browser())) throw Error("Browser required");
  const b = await page
    .context()
    .browser()
    .newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
  const a = page;
  const trace = {},
    errors = [];
  const click = (p, s) => p.getByText(s, { exact: true }).last().click();
  const fill = (p, k, v) => p.locator("[name=" + k + "]").fill(v);
  const wait = (p, s) =>
    p.getByText(s, { exact: true }).first().waitFor({ timeout: 4900 });
  async function snap(p, k) {
    await p.waitForTimeout(180);
    if (
      await p.evaluate(
        () => document.documentElement.scrollWidth > 390 || innerHeight !== 844,
      )
    )
      throw Error(k + " overflow");
    await p.screenshot({ path: "OUTDIR/" + k + ".png" });
  }
  async function measure(p, button, other, value, key) {
    await other.evaluate(() => {
      window.changes = [];
      window.observer = new MutationObserver(() =>
        window.changes.push([Date.now(), document.body.innerText]),
      );
      window.observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
    await p.evaluate(() =>
      document.addEventListener("click", () => (window.startAt = Date.now()), {
        capture: true,
        once: true,
      }),
    );
    await button.click();
    await wait(other, value);
    const end = await other.evaluate((value) => {
      window.observer.disconnect();
      return window.changes.find((c) => c[1].includes(value))?.[0];
    }, value);
    const elapsed = end - (await p.evaluate(() => window.startAt));
    if (!(elapsed >= 0 && elapsed < 5000)) throw Error(key + " " + elapsed);
    (trace[key] ??= []).push(elapsed);
  }
  try {
    for (const p of [a, b]) {
      p.setDefaultTimeout(4000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("dialog", (d) => d.accept());
      if (p === b) {
        await wait(a, "Quản lý tài khoản");
        if (await a.getByLabel("Cài đặt", { exact: true }).count())
          throw Error("Admin settings");
        for (const username of ["minh", "lan"]) {
          await click(a, "Thêm tài khoản");
          await fill(a, "name", username === "minh" ? "Minh" : "Lan");
          await fill(a, "username", username);
          await fill(a, "password", "isolated-password");
          await click(a, "Lưu tài khoản");
          await a.locator("dialog").waitFor({ state: "hidden" });
        }
        await a.getByLabel("Đăng xuất", { exact: true }).click();
        await fill(a, "username", "lan");
        await fill(a, "password", "isolated-password");
        await click(a, "Đăng nhập");
        await a.getByText(/Trực tuyến/).waitFor();
      }
      await p.goto(url);
      if (p === a) await snap(p, "01-login");
      await fill(p, "username", p === a ? "admin" : "minh");
      await fill(p, "password", "isolated-password");
      await click(p, "Đăng nhập");
      if (p === b) await p.getByText(/Trực tuyến/).waitFor();
    }
    await b.goto(url + "/admin/settings");
    await wait(b, "Cài đặt hệ thống");
    if (
      (await b.evaluate(
        async () =>
          (
            await fetch("/api/admin/users", {
              headers: { Authorization: "Bearer " + localStorage.token },
            })
          ).status,
      )) !== 403
    )
      throw Error("RBAC");
    await b.goto(url);
    await b.getByText(/Trực tuyến/).waitFor();
    const key = "biển";
    await click(a, "Nhập hàng");
    if ((await a.locator("dialog select").count()) === 1)
      await click(a, "+ Mặt hàng mới");
    const product = "Tôm sú";
    await fill(a, "name", product);
    await click(a, "Lưu mặt hàng");
    await a
      .locator("dialog select option")
      .filter({ hasText: product })
      .waitFor({ state: "attached" });
    await a.locator("dialog select").selectOption({ label: product + " · kg" });
    await fill(a, "quantity", "5.5");
    await fill(a, "cost", "150000");
    await fill(a, "price", "220000");
    await measure(a, a.locator("dialog .primary"), b, product, "stock");
    await snap(b, "02-stock");
    await click(a, "Đơn hàng");
    await click(a, "Lên đơn");
    await fill(a, "name", "Chị Lan");
    await fill(a, "phone", "0900000000");
    const address = "12 Lê Lợi, Huế & Cửa Bắc";
    await fill(a, "address", address);
    const select = a.locator("dialog select");
    await select.selectOption({
      value: await select
        .locator("option")
        .filter({ hasText: product })
        .getAttribute("value"),
    });
    await snap(a, "03-create");
    await measure(a, a.locator("dialog .primary"), b, "4.5 kg", "reserve");
    await wait(a, "Chị Lan");
    const row = a.locator("article").filter({ hasText: product });
    if (
      (await row.locator('a[href^="tel"]').getAttribute("href")) !==
      "tel:0900000000"
    )
      throw Error("phone");
    const link = row.locator('a[target="_blank"]');
    const expected =
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(address);
    if ((await link.getAttribute("href")) !== expected) throw Error("maps");
    await a
      .context()
      .route("https://www.google.com/**", (r) => r.fulfill({ body: "Maps" }));
    const popup = a.waitForEvent("popup");
    await link.click();
    const map = await popup;
    await map.waitForURL(expected);
    await map.close();
    await row.getByText("Cân lại / sửa").click();
    await a.locator("dialog input[type=number]").first().fill("0.5");
    await measure(a, a.locator("dialog .primary"), b, "5 kg", "edit");
    await click(b, "Đơn hàng");
    const other = b.locator("article").filter({ hasText: product });
    await measure(
      b,
      other.locator(".primary").first(),
      a,
      "Người giao · Minh",
      "claim",
    );
    await snap(b, "04-driver");
    for (const p of [a, b]) {
      if (
        await p
          .locator(".filters")
          .evaluate((el) => el.scrollWidth > el.clientWidth)
      )
        throw Error("filters clipped");
    }
    await row.getByText("Chat").click();
    await other.getByText("Chat").click();
    async function send(p, q, msg, kind) {
      await p.locator(".composer input").fill(msg);
      await measure(p, p.locator(".composer button"), q, msg, kind);
    }
    await send(a, b, "Giao giúp chị Lan " + key, "orderChat");
    await send(b, a, "Đã nhận " + key, "orderChat");
    await snap(a, "05-order-chat");
    for (const p of [a, b]) await p.locator("nav button").nth(2).click();
    for (let i = 0; i < 5; i++) {
      await send(a, b, "Đơn " + key + " · " + i, "chat");
      await send(b, a, "Đã giao " + key + " · " + i, "chat");
    }
    await snap(b, "06-chat");
    await b.locator("nav button").nth(1).click();
    await other.getByText("Tiền mặt").click();
    await other.getByText("Đã giao", { exact: true }).waitFor();
    await click(b, "Thống kê");
    await wait(b, "110.000 ₫");
    await snap(b, "07-report");
    await a.locator("header a").click();
    await fill(a, "shopName", "Hải sản Ba Nàng Tiên");
    await measure(
      a,
      a.locator("form .primary"),
      b,
      "Hải sản Ba Nàng Tiên",
      "settings",
    );
    await snap(a, "08-settings");
    await click(b, "Đơn hàng");
    await click(b, "Lên đơn");
    await b.locator("dialog select").selectOption({ index: 1 });
    await fill(b, "name", "Thử hoàn kho");
    await a.goto(url);
    await wait(a, "5 kg");
    await measure(b, b.locator("dialog .primary"), a, "4 kg", "reserve");
    await b
      .locator("article")
      .filter({ hasText: "Thử hoàn kho" })
      .getByText("Hủy", { exact: true })
      .click();
    await measure(b, b.locator("dialog .danger"), a, "5 kg", "cancel");
    await snap(a, "09-return");
    await a.context().setOffline(true);
    await a.reload();
    await wait(a, "Đang ngoại tuyến");
    await snap(a, "10-offline");
    if (errors.length) throw Error(errors.join());
    return "PASSED " + JSON.stringify(trace);
  } catch (e) {
    await a.screenshot({ path: "OUTDIR/error.png" });
    return (
      String(e).slice(0, 190) +
      " " +
      JSON.stringify(trace) +
      " " +
      (await a.innerText("body")).slice(-190) +
      " " +
      (await b.innerText("body")).slice(-120)
    );
  } finally {
    await b.close();
  }
};
