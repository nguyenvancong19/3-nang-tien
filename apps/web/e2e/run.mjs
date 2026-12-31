import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
if (process.env.TEST_DATABASE !== "isolated")
  throw Error("Use a fresh isolated test database");
const phase2 = process.argv.includes("--phase2");
const out = resolve(phase2 ? "../../docs/phase2-mobile" : "../../docs/step4");
mkdirSync(out, { recursive: true });
const client = new Client({ name: "seafood", version: "1" });
const chrome = process.env.CHROME_PATH;
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [
      "node_modules/@playwright/mcp/cli.js",
      "--isolated",
      "--headless",
      "--viewport-size",
      "390x844",
      "--output-dir",
      out,
      ...(chrome ? ["--executable-path", chrome] : ["--browser", "chromium"]),
    ],
  }),
);
try {
  const name = (await client.listTools()).tools.find((t) =>
    t.name.startsWith("browser_run_code"),
  ).name;
  console.log(name);
  const code = readFileSync(phase2 ? "e2e/phase2.js" : "e2e/mobile.js", "utf8")
    .trim()
    .replace(/;$/, "")
    .replaceAll("OUTDIR", out.replaceAll("\\", "/"));
  const response = await client.callTool(
    { name, arguments: { code } },
    undefined,
    { timeout: 110000 },
  );
  const result = response.content[0].text.split("### Ran")[0];
  console.log(result.slice(0, 1300));
  if (response.isError || !result.includes("PASSED")) process.exitCode = 1;
} finally {
  await client.close();
}
