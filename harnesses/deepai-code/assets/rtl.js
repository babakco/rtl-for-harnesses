/* ============================================================================
 * DeepAI Code RTL — rtl.js
 *
 * منطق پچ: هر بلوک متنی (پاراگراف/آیتم منو/فیلد تایپ/سلول جدول) که در آن
 * حداقل یک کاراکتر فارسی یا عربی باشد، dir="rtl" می‌گیرد — حتی اگر با حروف
 * لاتین یا علائم شروع شده باشد. بلوک‌های کد، ترمینال، ادیتور و دیف هرگز
 * دست‌کاری نمی‌شوند و LTR می‌مانند.
 *
 * فونت (Vazirmatn) در rtl.css اعمال می‌شود؛ این فایل فقط جهت را تعیین می‌کند.
 * وابستگی ندارد و در sandbox رندرر فقط از DOM استفاده می‌کند.
 * ========================================================================== */
(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__deepaiRtlLoaded) return;
  window.__deepaiRtlLoaded = true;

  /* ---------- پیکربندی ---------- */

  // فارسی/عربی: Arabic, Supplement, Extended-A, Extended-B, Presentation Forms
  var PERSIAN_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

  var MARK = "data-deepai-rtl";
  var PREV_DIR = "data-deepai-rtl-prev";

  // درخت‌هایی که هرگز نباید RTL شوند و پیمایش هم نباید از آن‌ها رد شود.
  var HARD_SKIP_SEL = [
    ".chat-markdown-shiki",
    ".chat-markdown-codeblock",
    ".shiki",
    ".monaco-editor",
    ".cm-editor",
    ".cm-content",
    ".xterm",
    ".diffs",
    "[data-diffs]",
    "[data-deepai-rtl-skip]",
    "head",
    "svg",
    "math",
    "script",
    "style",
    "noscript",
  ].join(",");

  var INLINE_CODE = { code: 1, kbd: 1, samp: 1, tt: 1, var: 1 };

  /* ---------- کمکی‌ها ---------- */

  function tagOf(el) {
    return el && el.tagName ? el.tagName.toLowerCase() : "";
  }

  function hasPersian(text) {
    return typeof text === "string" && text !== "" && PERSIAN_RE.test(text);
  }

  function isPlainTextPre(pre) {
    // <pre> فقط وقتی «متن ساده» است که کد نباشد؛ مثلاً پیش‌نمایش فایل .txt
    if (pre.querySelector("code")) return false;
    var cls = typeof pre.className === "string" ? pre.className : "";
    if (/(^|\s)shiki(\s|$)/.test(cls)) return false;
    if (pre.closest(".chat-markdown-shiki, .chat-markdown-codeblock")) return false;
    if (pre.hasAttribute("data-language")) return false;
    return true;
  }

  function isHardSkip(el) {
    var tag = tagOf(el);
    if (!tag) return false;
    if (tag === "pre") return !isPlainTextPre(el);
    if (INLINE_CODE[tag]) return false; // کد inline: پیمایش ادامه پیدا می‌کند
    try {
      return typeof el.matches === "function" && el.matches(HARD_SKIP_SEL);
    } catch (_e) {
      return false;
    }
  }

  function displayOf(el) {
    try {
      var d = window.getComputedStyle(el);
      return d ? d.display || "" : "";
    } catch (_e) {
      return "";
    }
  }

  function isInlineBox(el) {
    if (INLINE_CODE[tagOf(el)]) return true;
    var d = displayOf(el);
    return d === "inline" || d === "contents";
  }

  function fieldValue(el) {
    try {
      return typeof el.value === "string" ? el.value : "";
    } catch (_e) {
      return "";
    }
  }

  /* نزدیک‌ترین ظرف «پاراگرافی» برای یک گرهٔ متنی:
   * اولین والدی که display آن inline نیست و جزو کدها نیست. */
  function paragraphOf(textNode) {
    var el = textNode && textNode.parentElement;
    while (el && el !== document.body && el !== document.documentElement) {
      if (isHardSkip(el)) return null;
      if (!isInlineBox(el)) return el;
      el = el.parentElement;
    }
    return null;
  }

  /* ---------- اعمال / برگشت ---------- */

  function apply(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.hasAttribute(MARK)) return;
    var tag = tagOf(el);
    if (tag === "html" || tag === "body" || tag === "head") return;
    if (el.id === "root") return;

    var keepAlign = false;
    try {
      var ta = window.getComputedStyle(el).textAlign;
      if (ta === "center") keepAlign = true;
    } catch (_e) {}

    if (!el.hasAttribute(PREV_DIR)) {
      el.setAttribute(PREV_DIR, el.getAttribute("dir") || "");
    }
    el.setAttribute("dir", "rtl");
    el.setAttribute(MARK, keepAlign ? "keep" : "align");
  }

  function revert(el) {
    if (!el || !el.hasAttribute(MARK)) return;
    el.removeAttribute(MARK);
    if (el.hasAttribute(PREV_DIR)) {
      var prev = el.getAttribute(PREV_DIR);
      el.removeAttribute(PREV_DIR);
      if (prev) el.setAttribute("dir", prev);
      else if (el.getAttribute("dir") === "rtl") el.removeAttribute("dir");
    } else if (el.getAttribute("dir") === "rtl") {
      el.removeAttribute("dir");
    }
  }

  /* ارزیابی یک ظرف: باید RTL باشد یا نه. */
  function evaluate(el, noPromote) {
    if (!el || el.nodeType !== 1) return;
    var tag = tagOf(el);
    var text;
    if (tag === "input" || tag === "textarea") {
      text = fieldValue(el);
    } else {
      text = el.textContent || "";
    }
    if (hasPersian(text)) apply(el);
    else if (el.hasAttribute(MARK)) revert(el);

    if (!noPromote && el.hasAttribute(MARK)) {
      // آیتم لیست/سلول جدول: ظرف والد هم باید آینه شود تا نشانگر و
      // ترتیب ستون‌ها در سمت درست بیفتد.
      var ups = promoteTargets(el);
      for (var u = 0; u < ups.length; u++) evaluate(ups[u], true);
    }
  }

  /* ---------- جمع‌آوری ظرف‌ها ---------- */

  function collect(node, out) {
    if (!node) return;
    var type = node.nodeType;

    if (type === 3) {
      if (hasPersian(node.nodeValue)) {
        var p = paragraphOf(node);
        if (p) out.push(p);
      }
      return;
    }

    if (type === 9 || type === 11) {
      var kids = node.childNodes;
      for (var i = 0; i < kids.length; i++) collect(kids[i], out);
      return;
    }

    if (type !== 1) return;

    var tag = tagOf(node);
    if (tag === "input" || tag === "textarea") {
      if (hasPersian(fieldValue(node))) out.push(node);
      return;
    }
    if (isHardSkip(node)) return;

    var children = node.childNodes;
    for (var j = 0; j < children.length; j++) collect(children[j], out);
  }

  /* ---------- صف و اجرا ---------- */

  var queue = [];
  var scheduled = false;

  function flush() {
    scheduled = false;
    var roots = queue;
    queue = [];
    if (!roots.length) return;

    var found = [];
    for (var i = 0; i < roots.length; i++) {
      var r = roots[i];
      if (!r) continue;
      if (r.nodeType === 3) {
        if (!r.isConnected) continue;
        if (hasPersian(r.nodeValue)) {
          var p = paragraphOf(r);
          if (p) found.push(p);
        } else {
          // متن فارسی حذف شده: ظرف‌های علامت‌خورده را برای برگشت بررسی کن
          var hosts = rootHosts(r);
          for (var h = 0; h < hosts.length; h++) found.push(hosts[h]);
        }
        continue;
      }
      if (r.nodeType !== 1) continue;
      if (!r.isConnected) continue;
      collect(r, found);
      if (r.hasAttribute(MARK)) found.push(r);
    }

    var seen = typeof Set === "function" ? new Set() : null;
    for (var k = 0; k < found.length; k++) {
      var el = found[k];
      if (seen) {
        if (seen.has(el)) continue;
        seen.add(el);
      }
      evaluate(el);
    }
  }

  /* ظرف‌های والدی که باید همراه با فرزند آینه شوند. */
  function promoteTargets(el) {
    var tag = tagOf(el);
    var out = [];
    if (tag === "li") {
      var list = el.closest ? el.closest("ul, ol") : null;
      if (list) out.push(list);
    } else if (tag === "td" || tag === "th") {
      var table = el.closest ? el.closest("table") : null;
      if (table) out.push(table);
    } else if (tag === "tr") {
      var t = el.closest ? el.closest("table") : null;
      if (t) out.push(t);
    }
    return out;
  }

  function rootHosts(textNode) {
    // برای متن‌هایی که فارسی‌شان پاک شده، نزدیک‌ترین والدهای علامت‌خورده را برگردان
    var out = [];
    var el = textNode.parentElement;
    var depth = 0;
    while (el && depth < 4) {
      if (el.hasAttribute(MARK)) out.push(el);
      el = el.parentElement;
      depth++;
    }
    return out;
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(flush);
    } else {
      window.setTimeout(flush, 60);
    }
  }

  function enqueue(node) {
    if (!node) return;
    queue.push(node);
    schedule();
  }

  /* ---------- پویش اولیه ---------- */

  function scanAll() {
    var found = [];
    collect(document.documentElement, found);
    var seen = typeof Set === "function" ? new Set() : null;
    for (var i = 0; i < found.length; i++) {
      if (seen) {
        if (seen.has(found[i])) continue;
        seen.add(found[i]);
      }
      evaluate(found[i]);
    }
    document.documentElement.setAttribute("data-deepai-rtl-on", "1");
  }

  /* ---------- رخدادها ---------- */

  var observer = null;

  function onMutations(records) {
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (rec.type === "attributes") {
        // اپ جهت را بازنویسی کرد؟ دوباره اعمال کن.
        var t = rec.target;
        if (t && t.nodeType === 1 && t.hasAttribute(MARK) && t.getAttribute("dir") !== "rtl") {
          enqueue(t);
        }
        continue;
      }
      if (rec.type === "characterData") {
        enqueue(rec.target);
        continue;
      }
      var added = rec.addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType === 1 || n.nodeType === 3) enqueue(n);
      }
      // متن حذف‌شده: والد را دوباره بررسی کن
      if (rec.removedNodes && rec.removedNodes.length && rec.target) {
        enqueue(rec.target);
      }
    }
  }

  function onInput(event) {
    var t = event && event.target;
    if (!t || t.nodeType !== 1) return;
    var tag = tagOf(t);
    if (tag === "input" || tag === "textarea" || t.isContentEditable) {
      evaluate(t);
      if (t.isContentEditable) schedule();
    }
  }

  function start() {
    try {
      scanAll();
    } catch (_e) {}

    try {
      observer = new MutationObserver(onMutations);
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["dir"],
      });
    } catch (_e) {
      observer = null;
    }

    document.addEventListener("input", onInput, true);
    document.addEventListener(
      "compositionend",
      function (e) {
        onInput(e);
      },
      true,
    );

    // چند پویش تکمیلی برای محتوایی که React بعد از mount تزریق می‌کند.
    var delays = [120, 400, 1200, 2500];
    for (var i = 0; i < delays.length; i++) {
      window.setTimeout(function () {
        try {
          scanAll();
        } catch (_e) {}
      }, delays[i]);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  try {
    console.log("[deepai-rtl] ready");
  } catch (_e) {}
})();
