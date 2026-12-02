#!/usr/bin/env node
/**
 * smoke.mjs — آزمون دودی واقعی: برنامه را با یک پروفایل موقت بالا می‌آورد،
 * با پروتکل عیب‌یابی (CDP) داخل رندرر بررسی می‌کند که پچ فعال است، و بعد
 * برنامه را می‌بندد و پروفایل موقت را پاک می‌کند.
 *
 * چرا پروفایل موقت؟ چون برنامه قفل تک‌نمونه‌ای دارد و پروفایل کاربر را
 * نباید دست بزنیم.
 *
 * استفاده:
 *   node tools/smoke.mjs --app "/Applications/DeepAI Code RTL.app" [--timeout 90000] [--keep]
 *
 * کد خروج: 0 سالم | 1 آزمون شکست خورد | 2 ورودی نامعتبر
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import process from "node:process";
import { spawn } from "node:child_process";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const args = { app: null, timeout: 90000, keep: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--app") args.app = argv[++i];
    else if (a === "--timeout") args.timeout = Number(argv[++i]);
    else if (a === "--keep") args.keep = true;
    else if (a === "-h" || a === "--help") {
      process.stdout.write("usage: smoke.mjs --app <App.app> [--timeout ms] [--keep]\n");
      process.exit(0);
    } else {
      process.stderr.write(`smoke: آرگومان ناشناخته: ${a}\n`);
      process.exit(2);
    }
  }
  if (!args.app) {
    process.stderr.write("usage: smoke.mjs --app <App.app>\n");
    process.exit(2);
  }
  return args;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1500) });
      const list = await res.json();
      const page = list.find((t) => t.type === "page" && /^(deepai-code|app):\/\//.test(t.url));
      if (page) return page;
    } catch {
      /* هنوز بالا نیامده */
    }
    await sleep(500);
  }
  return null;
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    };
    ws.onerror = reject;
    ws.onopen = () =>
      resolve({
        send: (method, params = {}) =>
          new Promise((done) => {
            const myId = ++id;
            pending.set(myId, done);
            ws.send(JSON.stringify({ id: myId, method, params }));
          }),
        close: () => ws.close(),
      });
  });
}

async function evaluate(cli, expression) {
  const r = await cli.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result?.result?.value;
}

const PROBE = `(async () => {
  const host = document.createElement("div");
  host.id = "__deepai_rtl_probe__";
  host.className = "chat-markdown";
  host.style.cssText = "position:fixed;left:-9999px;top:0;width:600px";
  host.innerHTML =
    '<p id="__probe_p">Use this: سلام دنیا، این یک آزمون است.</p>' +
    '<div class="chat-markdown-codeblock"><div class="chat-markdown-shiki">' +
    '<pre class="shiki"><code id="__probe_code">// سلام' + String.fromCharCode(10) + 'const x = 1;</code></pre>' +
    "</div></div>";
  document.body.appendChild(host);
  await new Promise((r) => setTimeout(r, 350));
  const p = document.getElementById("__probe_p");
  const code = document.getElementById("__probe_code");
  const out = {
    dir: p.getAttribute("dir"),
    mark: p.getAttribute("data-deepai-rtl"),
    align: getComputedStyle(p).textAlign,
    font: getComputedStyle(p).fontFamily,
    codeDir: code.getAttribute("dir"),
    codeDirection: getComputedStyle(code).direction,
    text: p.textContent
  };
  host.remove();
  return out;
})()`;

const BASE_CHECKS = `(() => {
  const sheet = [...document.styleSheets].map((s) => s.href || "").find((h) => h.includes("/deepai-rtl/rtl.css"));
  return {
    url: location.href,
    scriptLoaded: !!window.__deepaiRtlLoaded,
    marker: document.documentElement.getAttribute("data-deepai-rtl-on"),
    stylesheet: sheet || null,
    fontReady: document.fonts.check("14px Vazirmatn"),
    marked: document.querySelectorAll("[data-deepai-rtl]").length
  };
})()`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const app = path.resolve(args.app);
  const bin = path.join(app, "Contents", "MacOS");

  if (!fs.existsSync(app)) {
    process.stderr.write(`smoke: برنامه پیدا نشد: ${app}\n`);
    process.exit(2);
  }
  let executableName = null;
  try {
    const { execFileSync } = await import("node:child_process");
    executableName = execFileSync(
      "/usr/bin/plutil",
      ["-extract", "CFBundleExecutable", "raw", "-o", "-", path.join(app, "Contents", "Info.plist")],
      { encoding: "utf8" },
    ).trim();
  } catch {
    process.stderr.write("smoke: CFBundleExecutable خوانده نشد\n");
    process.exit(2);
  }
  const executable = path.join(bin, executableName);
  if (!fs.existsSync(executable)) {
    process.stderr.write(`smoke: فایل اجرایی پیدا نشد: ${executable}\n`);
    process.exit(2);
  }

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "deepai-rtl-smoke-"));
  const port = await freePort();
  process.stdout.write(`smoke: اجرای برنامه با پروفایل موقت (CDP :${port})\n`);

  // اگر شل والد (مثلاً یک اپ الکترون دیگر) ELECTRON_RUN_AS_NODE را ست کرده باشد،
  // برنامه به‌جای رابط گرافیکی مثل Node اجرا می‌شود و هیچ رندرری بالا نمی‌آید.
  const { ELECTRON_RUN_AS_NODE: _runAsNode, ...baseEnv } = process.env;
  const child = spawn(executable, [`--remote-debugging-port=${port}`], {
    env: { ...baseEnv, T3CODE_DESKTOP_USER_DATA_DIR: profile },
    detached: true,
    stdio: "ignore",
  });

  let failed = false;
  const note = (ok, label, extra = "") => {
    process.stdout.write(`${ok ? "ok  " : "FAIL"} ${label}${extra ? ` — ${extra}` : ""}\n`);
    if (!ok) failed = true;
  };

  try {
    const page = await waitForTarget(port, args.timeout);
    if (!page) {
      note(false, "رندرر برنامه در زمان مجاز بالا نیامد");
      throw new Error("no target");
    }
    const cli = await connect(page.webSocketDebuggerUrl);

    const base = await evaluate(cli, BASE_CHECKS);
    note(base.scriptLoaded === true, "rtl.js در رندرر اجرا شده");
    note(base.marker === "1", "پویش اولیه انجام شده (data-deepai-rtl-on=1)");
    note(!!base.stylesheet, "rtl.css از مسیر deepai-rtl لود شده", base.stylesheet || "-");
    note(base.fontReady === true, "فونت Vazirmatn در دسترس است");

    const probe = await evaluate(cli, PROBE);
    note(probe.dir === "rtl", "پاراگراف فارسیِ شروع‌شده با لاتین RTL شد", `dir=${probe.dir}`);
    note(probe.align === "right", "تراز پاراگراف فارسی راست شد", probe.align);
    note(/Vazirmatn/.test(probe.font || ""), "فونت پاراگراف فارسی وزیرمتن است", (probe.font || "").slice(0, 32));
    note(probe.codeDir === null, "بلوک کد RTL نشد", `dir=${probe.codeDir}`);
    note(probe.codeDirection === "ltr", "جهت بلوک کد LTR ماند", probe.codeDirection);

    cli.close();
  } catch (e) {
    note(false, "اجرای آزمون", e.message);
  } finally {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* شاید تمام شده */
    }
    await sleep(1500);
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      /* تمام شده */
    }
    if (!args.keep) fs.rmSync(profile, { recursive: true, force: true });
    else process.stdout.write(`smoke: پروفایل موقت نگه داشته شد: ${profile}\n`);
  }

  process.stdout.write(failed ? "smoke: شکست\n" : "smoke: سالم\n");
  process.exit(failed ? 1 : 0);
}

main();
