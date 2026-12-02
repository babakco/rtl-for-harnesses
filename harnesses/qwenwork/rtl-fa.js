/* ============================================================================
 * QwenWork-RTL — runtime payload
 * ----------------------------------------------------------------------------
 * قانون: هر پاراگراف/بلوک/فیلدی که حتی یک حرف فارسی داشته باشد
 *        => dir=rtl + فونت وزیرمتن
 *        حتی اگر با حروف یا علائم انگلیسی شروع شده باشد.
 *
 * پوشش:
 *   - خروجی دستیار: .markdown-body (data-part-type="text")
 *   - حباب پیام کاربر: [data-conversation-user-text]
 *   - کامپوزر: .chat-input-editor-text
 *   - نمایش فایل غیرکد: [data-slot="markdown-file-editor"] (CodeMirror)
 *   - منوهای چندگزینه‌ای: [data-slot="choice-group"]
 *   - هر متن دیگری که در DOM رندر شود (اسکن عمومی)
 *
 * استثناها: کد (pre/code)، فرمول KaTeX، ترمینال، آیکون‌ها، مسیر فایل.
 * ========================================================================= */
(function () {
  "use strict";

  var VERSION = "2.0.0";
  var CLS_FA = "qwen-rtl-fa";
  var CLS_FONT = "qwen-rtl-font";
  var CLS_INPUT = "qwen-rtl-input";
  var CLS_FILE = "qwen-rtl-file";

  // حروف فارسی/عربی + علائم الحاقی (نیم‌فاصله، ZWNJ/ZWJ)
  var FA_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u200C\u200D]/;

  function hasFA(s) {
    return !!s && FA_RE.test(s);
  }

  // ---- ابزار جهت ----
  function setRTL(el, cls) {
    if (!el.classList.contains(cls)) el.classList.add(cls);
    if (el.getAttribute("dir") !== "rtl") el.setAttribute("dir", "rtl");
    if (el.getAttribute("lang") !== "fa") el.setAttribute("lang", "fa");
  }
  function clearRTL(el, cls) {
    if (el.classList.contains(cls)) el.classList.remove(cls);
    if (el.getAttribute("dir") === "rtl") el.removeAttribute("dir");
    if (el.getAttribute("lang") === "fa") el.removeAttribute("lang");
  }

  // ---- استثناها ----
  var CODE_SEL =
    "pre, code, kbd, samp, tt, .katex, .katex *, .xterm, canvas, " +
    ".cm-md-code, .cm-md-code *, .cm-md-indented-code, .cm-md-formula, " +
    ".cm-md-mermaid, .cm-md-language, .cm-md-metadata, .cm-md-metadata *, " +
    ".cm-md-fence-toolbar, .cm-md-code-actions, .monaco-editor";

  function isCodeEl(el) {
    if (!el || !el.closest) return false;
    return !!el.closest(CODE_SEL);
  }
  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return true;
    return !!el.isContentEditable;
  }

  // ---- ۱) بلوک‌های متن (خروجی دستیار، حباب کاربر، منوها، متن عمومی) ----
  var BLOCK_TAGS = [
    "p", "li", "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "td", "th", "dt", "dd", "figcaption", "summary"
  ];
  var BLOCK_SCOPES = [
    ".markdown-body",
    "[data-conversation-user-text]",
    '[data-part-type="text"]',
    '[data-slot="message-content-stack"]',
    "#root"
  ];
  var BLOCK_SEL = [];
  for (var si = 0; si < BLOCK_SCOPES.length; si++) {
    for (var ti = 0; ti < BLOCK_TAGS.length; ti++) {
      BLOCK_SEL.push(BLOCK_SCOPES[si] + " " + BLOCK_TAGS[ti]);
    }
  }

  // منوهای چندگزینه‌ای: آیتم‌های کلیک‌شدنی که متن‌شان مستقیم داخل خودشان است
  // (label/button/role=…) و با اسکن پاراگراف‌ها گرفته نمی‌شوند.
  var CHOICE_SEL = [
    '[data-slot="choice-group"] label',
    '[data-slot="choice-group"] button',
    '[data-slot="choice-group"] > div',
    '[role="menuitem"]',
    '[role="menuitemradio"]',
    '[role="menuitemcheckbox"]',
    '[role="option"]',
    '[role="radio"]',
    '[role="checkbox"]',
    '[role="tab"]'
  ].join(",");

  BLOCK_SEL = BLOCK_SEL.concat([CHOICE_SEL]).join(",");

  function processBlock(el) {
    if (!el || el.nodeType !== 1) return;
    if (isCodeEl(el)) return;
    if (isEditable(el)) return;
    var t = el.textContent || "";
    if (!t || t.length > 20000) return;
    if (hasFA(t)) setRTL(el, CLS_FA);
    else clearRTL(el, CLS_FA);
  }

  // ---- ۲) حباب پیام کاربر (کل بلوک، نه تک‌پاراگراف) ----
  var USER_SEL = "[data-conversation-user-text]";

  function processUserBubble(el) {
    if (!el || el.nodeType !== 1) return;
    if (isCodeEl(el)) return;
    var t = el.innerText || el.textContent || "";
    if (!t) {
      clearRTL(el, CLS_FA);
      clearRTL(el, CLS_FONT);
      return;
    }
    if (t.length > 20000) return;
    if (hasFA(t)) {
      setRTL(el, CLS_FA);
      if (!el.classList.contains(CLS_FONT)) el.classList.add(CLS_FONT);
    } else {
      clearRTL(el, CLS_FA);
      clearRTL(el, CLS_FONT);
    }
  }

  // ---- ۳) کامپوزر (ورودی تایپ) ----
  function editableText(el) {
    if (!el) return "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el.value || "";
    return el.innerText || el.textContent || "";
  }

  var INPUT_SEL =
    'textarea, input[type="text"], [contenteditable="true"], ' +
    '[contenteditable="plaintext-only"], .chat-input-editor-text';

  function processInput(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.closest && el.closest(".xterm, .monaco-editor, .cm-content")) return;
    var t = editableText(el);
    if (hasFA(t)) {
      if (!el.classList.contains(CLS_INPUT)) el.classList.add(CLS_INPUT);
      if (!el.classList.contains(CLS_FONT)) el.classList.add(CLS_FONT);
      try {
        el.setAttribute("dir", "rtl");
      } catch (e) {}
    } else {
      if (el.classList.contains(CLS_INPUT)) {
        el.classList.remove(CLS_INPUT);
        el.classList.remove(CLS_FONT);
        try {
          el.removeAttribute("dir");
        } catch (e) {}
      }
    }
  }

  // ---- ۴) نمایش فایل غیرکد (CodeMirror) ----
  var FILE_VIEW_SEL = '[data-slot="markdown-file-editor"]';
  var MAX_DOC_CHARS = 400000;

  // پسوندهای متنی/مستنداتی که RTL می‌شوند؛ فایل کد LTR می‌ماند
  var PROSE_EXT = {
    md: 1, markdown: 1, mdx: 1, txt: 1, text: 1, log: 1, rst: 1,
    adoc: 1, asciidoc: 1, org: 1, csv: 1, tsv: 1, ini: 1, cfg: 1,
    conf: 1, env: 1, srt: 1, vtt: 1, tex: 0
  };

  function fileExt(path) {
    if (!path) return "";
    var slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    var dot = path.lastIndexOf(".");
    if (dot <= slash || dot === path.length - 1) return "";
    return path.slice(dot + 1).toLowerCase();
  }

  function isProsePath(path) {
    if (!path) return true; // مسیر نامشخص => متن فرض می‌شود
    var ext = fileExt(path);
    if (!ext) return true; // README / LICENSE / بدون پسوند
    return PROSE_EXT[ext] === 1;
  }

  function activeFilePath(viewEl) {
    var host = viewEl.closest && viewEl.closest("[data-file-editor-path]");
    if (host) {
      var p = host.getAttribute("data-file-editor-path");
      if (p) return p;
    }
    var all = document.querySelectorAll("[data-file-editor-path]");
    if (all.length) {
      var last = all[all.length - 1];
      if (last.offsetParent !== null || all.length === 1) {
        return last.getAttribute("data-file-editor-path") || "";
      }
    }
    return "";
  }

  // متن کامل سند از CodeMirror (DOM مجازی فقط بخشی را دارد)
  function viewDocText(viewEl) {
    try {
      var cm = viewEl.querySelector(".cm-content");
      var tile = cm && cm.cmTile;
      var view = tile && tile.view;
      if (view && view.state && view.state.doc) {
        var s = view.state.doc.toString();
        if (s) return s.length > MAX_DOC_CHARS ? s.slice(0, MAX_DOC_CHARS) : s;
      }
    } catch (e) {}
    try {
      var c = viewEl.querySelector(".cm-content");
      return c ? c.textContent || "" : "";
    } catch (e2) {
      return "";
    }
  }

  function scanFileViews() {
    var views;
    try {
      views = document.querySelectorAll(FILE_VIEW_SEL);
    } catch (e) {
      return;
    }
    for (var i = 0; i < views.length; i++) {
      var v = views[i];
      var path = activeFilePath(v);
      if (!isProsePath(path)) {
        clearRTL(v, CLS_FILE);
        continue;
      }
      if (hasFA(viewDocText(v))) setRTL(v, CLS_FILE);
      else clearRTL(v, CLS_FILE);
    }
  }

  // ---- ۵) فونت: هر ظرف متنی که فارسی دارد ----
  function applyFont(el) {
    if (!el || el.nodeType !== 1) return;
    if (isCodeEl(el)) return;
    var t = el.textContent || "";
    if (!t || t.length > 20000) return;
    if (hasFA(t)) {
      if (!el.classList.contains(CLS_FONT)) el.classList.add(CLS_FONT);
    } else if (el.classList.contains(CLS_FONT)) {
      el.classList.remove(CLS_FONT);
    }
  }

  var FONT_SEL = [
    ".markdown-body",
    "[data-conversation-user-text]",
    '[data-part-type="text"]',
    '[data-slot="choice-group"]',
    '[data-slot="message-content-stack"]'
  ].join(",");

  // ---- اسکن کلی ----
  function scanAll(root) {
    scanFileViews();

    var scope = root && root.querySelectorAll ? root : document;

    var blocks;
    try {
      blocks = scope.querySelectorAll(BLOCK_SEL);
    } catch (e) {
      blocks = [];
    }
    var limit = blocks.length > 2500 ? 2500 : blocks.length;
    for (var i = 0; i < limit; i++) processBlock(blocks[i]);

    var bubbles;
    try {
      bubbles = scope.querySelectorAll(USER_SEL);
    } catch (e) {
      bubbles = [];
    }
    for (var b = 0; b < bubbles.length; b++) processUserBubble(bubbles[b]);

    var fonts;
    try {
      fonts = scope.querySelectorAll(FONT_SEL);
    } catch (e) {
      fonts = [];
    }
    for (var f = 0; f < fonts.length; f++) applyFont(fonts[f]);

    // اگر خود root یک عنصر واجد شرط بود
    if (scope !== document && scope.nodeType === 1 && scope.matches) {
      try {
        if (scope.matches(USER_SEL)) processUserBubble(scope);
      } catch (e) {}
      try {
        if (scope.matches(INPUT_SEL)) processInput(scope);
      } catch (e) {}
    }

    var inputs;
    try {
      inputs = scope.querySelectorAll(INPUT_SEL);
    } catch (e) {
      inputs = [];
    }
    for (var j = 0; j < inputs.length; j++) {
      var inp = inputs[j];
      if (inp.getAttribute && inp.getAttribute("type") === "hidden") continue;
      if (inp.getAttribute && inp.getAttribute("contenteditable") === "false") continue;
      processInput(inp);
    }
  }

  // ---- زمان‌بند مقاوم (در پنجره مخفی rAF نمی‌چرخد) ----
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    var done = false;
    var run = function () {
      if (done) return;
      done = true;
      pending = false;
      try {
        scanAll(document);
      } catch (e) {}
    };
    try {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    } catch (e) {}
    setTimeout(run, 60);
  }

  function startLoop(delay) {
    try {
      scanAll(document);
    } catch (e) {}
    setTimeout(function loop() {
      try {
        scanAll(document);
      } catch (e) {}
      setTimeout(loop, delay);
    }, delay);
  }

  function start() {
    try {
      scanAll(document);
    } catch (e) {}

    try {
      if (typeof MutationObserver !== "undefined") {
        var mo = new MutationObserver(function (muts) {
          var onlySelf = true;
          for (var i = 0; i < muts.length; i++) {
            var m = muts[i];
            if (m.type !== "attributes" || m.attributeName !== "class") {
              onlySelf = false;
              break;
            }
          }
          if (onlySelf) return;
          schedule();
        });
        mo.observe(document.documentElement, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: false
        });
      }
    } catch (e) {}

    startLoop(2000);

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) schedule();
    });
  }

  document.addEventListener(
    "input",
    function (e) {
      var t = e.target;
      if (!t || t.nodeType !== 1) return;
      try {
        if (t.matches && t.matches(INPUT_SEL)) {
          processInput(t);
        } else if (t.closest) {
          var ed = t.closest(INPUT_SEL);
          if (ed) processInput(ed);
          var bub = t.closest(USER_SEL);
          if (bub) processUserBubble(bub);
        }
      } catch (err) {}
      schedule();
    },
    true
  );

  document.addEventListener("focusin", function (e) {
    var t = e.target;
    if (t && t.matches && t.matches(INPUT_SEL)) {
      try {
        processInput(t);
      } catch (err) {}
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  window.__qwenworkRTL = {
    version: VERSION,
    rescan: function () {
      scanAll(document);
    }
  };

  try {
    console.log("[qwenwork-rtl] active v" + VERSION);
  } catch (e) {}
})();
