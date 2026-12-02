/* ===========================================================================
 * Perch Terminal — RTL / Vazirmatn patch  (renderer payload)
 *
 * Loaded from the Electron preload script, so it runs in every window of the
 * app *before* the remote web UI renders.  It is deliberately generic: the
 * Perch UI is served from app.perchai.app, so no build-time selectors exist
 * inside the app archive.  Everything here works off the live DOM.
 *
 * What it does
 *   1. Vazirmatn (variable, weights 100–900) is installed as the app's UI
 *      font: the app's own CSS variables (--font-inter / --font-sans) are
 *      overridden, so every text node that used the app font now uses
 *      Vazirmatn — composer, messages, menus, dialogs, markdown previews.
 *      Code, the terminal and code editors keep their monospace font.
 *   2. Any block of text (paragraph, list item, heading, table cell, leaf
 *      container, menu item, tooltip, plain-text/markdown file preview) that
 *      contains at least one Persian/Arabic character is switched to RTL —
 *      no matter whether the text *starts* with Latin letters or symbols.
 *      Blocks without RTL characters are left untouched (and reverted).
 *   3. Composer / inputs: direction follows what is typed, live.
 *
 * Code is never flipped: <code>, <pre> with highlighted tokens, the xterm
 * terminal, CodeMirror/Monaco and KaTeX/MathJax keep direction:ltr.
 * =========================================================================== */

;(function () {
  "use strict";

  /* NB: at preload time the document exists but <html>/<body> may not yet —
     boot() waits for DOMContentLoaded instead of bailing out here. */
  if (typeof document === "undefined") return;
  if (typeof window === "undefined") return;
  if (window.__PERCH_RTL_PATCH_VERSION__) return;
  var VERSION = "1.2.1";
  window.__PERCH_RTL_PATCH_VERSION__ = VERSION;

  /* ------------------------------------------------------------------ */
  /* configuration                                                       */
  /* ------------------------------------------------------------------ */

  var FONT_FAMILY = "Vazirmatn";
  var FONT_FILE = "Vazirmatn-Variable.ttf";
  var FONT_STACK =
    "'Vazirmatn','Inter','Inter Fallback',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";

  var STYLE_ID = "perch-rtl-patch-styles";
  var MARK = "data-perch-rtl"; /* on a block whose text is RTL        */
  var FIELD_MARK = "data-perch-rtl-field"; /* on a composer / input        */

  /* Persian, Arabic, Arabic supplement/extended, Arabic presentation forms,
     Hebrew, plus the explicit RTL marks.  A single hit is enough. */
  var RTL_RE =
    /[\u0590-\u07BF\u07C0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u200F\u202B\u202E]/;

  /* Never look inside these: they are code / terminal / maths. */
  var SKIP_SEL =
    ".xterm,.cm-editor,.monaco-editor,.katex,.katex-display,mjx-container,math,svg,code,kbd,samp,script,style,noscript,textarea,input,[contenteditable='true'],[contenteditable='']";

  /* Blocks that carry a paragraph of human text. */
  var BLOCK_SEL = [
    "p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote",
    "dd", "dt", "figcaption", "caption", "summary", "legend",
    "td", "th", "address",
    "[role='menuitem']", "[role='menuitemcheckbox']", "[role='menuitemradio']",
    "[role='option']", "[role='listitem']", "[role='heading']",
    "[role='paragraph']", "[role='tab']", "[role='treeitem']",
    "[role='gridcell']", "[role='cell']", "[role='rowheader']",
    "[role='columnheader']", "[role='tooltip']", "[role='alert']",
    "[role='status']", "[role='note']", "[role='listbox']", "[role='dialog']",
    "[role='menu']", "[role='menubar']", "[role='tree']", "[role='grid']"
  ].join(",");

  /* Leaf-ish containers: menu rows, badges, buttons, message bubbles that are
     not built from <p>.  Only used when they do not hold block elements. */
  var LEAF_SEL = [
    "div", "span", "button", "a", "strong", "em", "b", "i", "small", "mark",
    "time", "abbr", "label"
  ].join(",");

  var BLOCK_CHILD_SEL =
    "div,p,ul,ol,li,pre,table,thead,tbody,tr,td,th,h1,h2,h3,h4,h5,h6,blockquote,section,article,header,footer,nav,form,aside,figure,dl";

  /* Text fields / composers. */
  var FIELD_SEL = [
    "textarea",
    "input:not([type])",
    "input[type='text']",
    "input[type='search']",
    "input[type='url']",
    "input[type='email']",
    "input[type='tel']",
    "[contenteditable='']",
    "[contenteditable='true']",
    "[contenteditable='plaintext-only']"
  ].join(",");

  var LIST_SEL = "ul,ol";

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function hasRTL(text) {
    return typeof text === "string" && text.length > 0 && RTL_RE.test(text);
  }

  function logWarn(msg) {
    try {
      console.warn("[perch-rtl] " + msg);
    } catch (e) {
      /* ignore */
    }
  }

  function isSkipped(el) {
    if (!el || el.nodeType !== 1) return true;
    var skip = el.closest(SKIP_SEL);
    return !!skip;
  }

  /* ------------------------------------------------------------------ */
  /* font                                                               */
  /* ------------------------------------------------------------------ */

  function bufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var chunk = 0x8000;
    var out = "";
    for (var i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(out);
  }

  function readFontBase64() {
    /* 1. preload (Node available): read the font shipped inside app.asar */
    try {
      if (typeof require === "function") {
        var fs = require("fs");
        var path = require("path");
        var file = path.join(__dirname, "rtl-assets", FONT_FILE);
        var buf = fs.readFileSync(file);
        return bufferToBase64(
          buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
        );
      }
    } catch (e) {
      /* fall through to the injected/test copy */
    }
    /* 2. test harness / hand-injected copy */
    var injected = window.__PERCH_RTL_FONT_BASE64__;
    if (typeof injected === "string" && injected.length > 100) return injected;
    if (injected && typeof injected[FONT_FILE] === "string") {
      return injected[FONT_FILE];
    }
    return null;
  }

  function fontFaceCSS() {
    var b64 = readFontBase64();
    if (!b64) {
      logWarn("font data not found — Vazirmatn not installed");
      return "";
    }
    return (
      "@font-face{font-family:'" +
      FONT_FAMILY +
      "';" +
      "src:url(data:font/ttf;base64," +
      b64 +
      ") format('truetype');" +
      "font-weight:100 900;font-style:normal;font-display:swap}" +
      "@font-face{font-family:'" +
      FONT_FAMILY +
      "';" +
      "src:url(data:font/ttf;base64," +
      b64 +
      ") format('truetype');" +
      "font-weight:100 900;font-style:italic;font-display:swap}"
    );
  }

  /* ------------------------------------------------------------------ */
  /* stylesheet                                                         */
  /* ------------------------------------------------------------------ */

  var cssCache = null;

  function buildCSS() {
    if (cssCache !== null) return cssCache;
    var css = [];
    var stack = FONT_STACK;

    css.push(fontFaceCSS());

    /* --- 1. Vazirmatn -------------------------------------------------- */
    /* The app drives every font through these two variables. */
    css.push(
      ":root{--font-inter:" + stack + "!important;--font-sans:" + stack + "!important}"
    );
    css.push("html,body{font-family:" + stack + "!important}");
    /* Next.js applies its font class to <html>; the class name is hashed, so
       match the stable prefix/suffix instead. */
    css.push(
      "[class*='inter_'][class*='__className']{font-family:" + stack + "!important}"
    );
    /* Form controls do not inherit the body font. */
    css.push(
      "textarea,input,select,option,button,optgroup,[data-perch-rtl-field]{font-family:" +
        stack +
        "!important}"
    );

    /* --- 2. code stays code -------------------------------------------- */
    css.push(
      "pre,code,kbd,samp,var,tt,.xterm,.xterm *,.cm-editor,.cm-editor *,.monaco-editor,.monaco-editor *" +
        "{font-family:var(--mono,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace)!important}"
    );
    css.push(
      "code,.xterm,.cm-editor .cm-content,.monaco-editor .view-lines,.katex,mjx-container,math" +
        "{direction:ltr!important;unicode-bidi:isolate!important;text-align:left!important}"
    );

    /* --- 3. RTL blocks -------------------------------------------------- */
    css.push(
      "[" +
        MARK +
        "='rtl']{direction:rtl!important;text-align:start!important;unicode-bidi:isolate!important}"
    );
    /* Blocks nested in a marked container keep the same base direction even if
       the app gives them dir="ltr" or dir="auto" of their own. */
    css.push(
      "[" +
        MARK +
        "='rtl'] :is(p,li,h1,h2,h3,h4,h5,h6,blockquote,dd,dt,div,td,th,figcaption,summary)" +
        "{direction:rtl!important;text-align:start!important;unicode-bidi:isolate!important}"
    );
    /* The app may set dir on the wrapper of a message (dir="auto" etc.). */
    css.push(
      "[dir='ltr']>[" +
        MARK +
        "='rtl'],[dir='rtl']>[" +
        MARK +
        "='ltr']{text-align:start!important}"
    );
    /* RTL lists: mirror the marker side. */
    css.push(
      "[" +
        MARK +
        "='rtl']:is(ul,ol){list-style-position:outside!important}"
    );

    /* --- 4. composer / inputs ------------------------------------------ */
    css.push(
      "[" +
        FIELD_MARK +
        "='rtl']{direction:rtl!important;text-align:right!important}"
    );
    css.push(
      "[" +
        FIELD_MARK +
        "='ltr']{direction:ltr!important;text-align:left!important}"
    );
    css.push(
      "[" +
        FIELD_MARK +
        "='rtl'] :is(p,div,li,h1,h2,h3,h4,h5,h6,blockquote,span,br)" +
        "{direction:rtl!important;text-align:right!important;unicode-bidi:normal!important}"
    );
    css.push(
      "[" +
        FIELD_MARK +
        "='ltr'] :is(p,div,li,h1,h2,h3,h4,h5,h6,blockquote)" +
        "{direction:ltr!important;text-align:left!important;unicode-bidi:normal!important}"
    );
    /* placeholder follows the field direction with no extra rule; keep the
       caret on the correct side for empty Persian fields */
    css.push(
      "[" + FIELD_MARK + "='rtl']::placeholder{text-align:right}"
    );

    cssCache = css.filter(Boolean).join("\n");
    return cssCache;
  }

  function ensureStyles() {
    var existing = document.getElementById(STYLE_ID);
    if (existing) return existing;
    var head = document.head || document.documentElement;
    if (!head) return null;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.setAttribute("data-perch-rtl", VERSION);
    style.textContent = buildCSS();
    head.appendChild(style);
    return style;
  }

  /* ------------------------------------------------------------------ */
  /* marking                                                             */
  /* ------------------------------------------------------------------ */

  var savedPadding = new WeakMap();

  function markElement(el) {
    if (el.getAttribute(MARK) === "rtl") return;
    el.setAttribute(MARK, "rtl");
    if (el.tagName === "LI") {
      el.style.listStylePosition = "inside";
      syncList(el);
      return;
    }
    if (el.matches && el.matches(LIST_SEL)) {
      /* markers of an RTL list sit on the right, so mirror the padding */
      var cs = window.getComputedStyle(el);
      var pl = parseFloat(cs.paddingLeft) || 0;
      var pr = parseFloat(cs.paddingRight) || 0;
      if (pl > 0 || pr > 0) {
        savedPadding.set(el, { left: el.style.paddingLeft, right: el.style.paddingRight });
        el.style.paddingRight = pl + "px";
        el.style.paddingLeft = pr + "px";
      }
    }
  }

  /* A list is mirrored as a whole only when every item in it is RTL. */
  function syncList(li) {
    var list = li.parentElement;
    if (!list || !list.matches || !list.matches(LIST_SEL)) return;
    var items = list.children;
    var allRTL = true;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.tagName !== "LI") continue;
      if (!(item.textContent || "").trim()) continue;
      if (item.getAttribute(MARK) !== "rtl") {
        allRTL = false;
        break;
      }
    }
    if (allRTL) markElement(list);
    else unmarkElement(list);
  }

  function unmarkElement(el) {
    if (!el.hasAttribute(MARK)) return;
    el.removeAttribute(MARK);
    if (savedPadding.has(el)) {
      var saved = savedPadding.get(el);
      el.style.paddingLeft = saved.left;
      el.style.paddingRight = saved.right;
      savedPadding.delete(el);
    }
    if (el.tagName === "LI") {
      el.style.listStylePosition = "";
      var list = el.parentElement;
      if (list && list.matches && list.matches(LIST_SEL)) unmarkElement(list);
    }
  }

  /* Applies the rule: text contains >= 1 Persian char -> RTL. */
  function consider(el) {
    if (!el || el.nodeType !== 1) return;
    if (isSkipped(el)) return;
    if (el.tagName === "PRE") return considerPre(el);
    /* A container (menu, dialog, list item with paragraphs, table cell with
       blocks) is not flipped as a whole: its own blocks decide, one by one,
       so an English item next to a Persian one keeps its direction. */
    if (el.children && el.children.length && el.querySelector(BLOCK_CHILD_SEL)) {
      unmarkElement(el);
      return;
    }
    if (!hasRTL(el.textContent || "")) {
      unmarkElement(el);
      return;
    }
    markElement(el);
  }

  /* Plain-text / markdown file previews are often a bare <pre>.  Flip them,
     but never a code block: highlighted tokens or a code marker means code. */
  function isCodeLikePre(pre) {
    if (pre.querySelector("code,[class*='token'],[class*='hljs'],[class*='shiki'],[class*='prism'],[class*='highlight'],[class*='linenumber'],[data-line]"))
      return true;
    var probe = pre;
    for (var depth = 0; probe && depth < 4; depth++) {
      var cls = probe.className;
      if (typeof cls === "string" && cls) {
        if (/code|highlight|shiki|hljs|prism|source|terminal/i.test(cls)) return true;
      }
      if (probe.hasAttribute && (probe.hasAttribute("data-language") || probe.hasAttribute("data-code-block")))
        return true;
      probe = probe.parentElement;
    }
    return false;
  }

  function considerPre(pre) {
    if (pre.closest(".xterm,.cm-editor,.monaco-editor")) return;
    var text = pre.textContent || "";
    if (!hasRTL(text) || isCodeLikePre(pre)) {
      unmarkElement(pre);
      return;
    }
    markElement(pre);
  }

  function considerLeaf(el) {
    if (!el || el.nodeType !== 1) return;
    if (isSkipped(el)) return;
    if (el.closest(BLOCK_SEL)) return; /* the block itself already covers it */
    var kids = el.children;
    var hasElementKids = kids && kids.length > 0;
    if (hasElementKids && el.querySelector(BLOCK_CHILD_SEL)) return;
    var text = el.textContent || "";
    if (text.length < 2) {
      unmarkElement(el);
      return;
    }
    /* Long mixed containers are layout, not a paragraph: leave them alone. */
    if (hasElementKids && text.length > 400) {
      unmarkElement(el);
      return;
    }
    if (!hasRTL(text)) {
      unmarkElement(el);
      return;
    }
    markElement(el);
  }

  function eachIn(root, selector, fn) {
    var scope = root && root.nodeType === 1 ? root : document;
    if (!scope.querySelectorAll) return;
    var list = scope.querySelectorAll(selector);
    for (var i = 0; i < list.length; i++) fn(list[i]);
    if (root && root.nodeType === 1 && root.matches && root.matches(selector)) fn(root);
  }

  /* ------------------------------------------------------------------ */
  /* text fields (composer, search boxes, rename dialogs)                */
  /* ------------------------------------------------------------------ */

  /* Native <select>: Chrome draws the popup itself, but it honours `dir` on the
     options and on the control, so a Persian option is shown right-to-left. */
  function updateSelect(sel) {
    var options = sel.options || [];
    for (var i = 0; i < options.length; i++) {
      var option = options[i];
      var text = option.textContent || "";
      if (hasRTL(text)) {
        if (option.getAttribute("dir") !== "rtl") option.setAttribute("dir", "rtl");
      } else if (option.getAttribute("dir") === "rtl") {
        option.removeAttribute("dir");
      }
    }
    var current = sel.selectedIndex >= 0 ? options[sel.selectedIndex] : null;
    var dir = current && hasRTL(current.textContent || "") ? "rtl" : "ltr";
    if (sel.getAttribute("dir") !== dir) sel.setAttribute("dir", dir);
  }

  function fieldText(el) {
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el.value || "";
    return el.textContent || "";
  }

  function updateField(el) {
    if (!el || el.nodeType !== 1) return;
    var text = fieldText(el);
    var dir;
    if (!text || !text.trim()) {
      /* empty: keep the field's natural direction */
      dir = el.getAttribute("dir") === "rtl" ? "rtl" : "ltr";
    } else {
      dir = hasRTL(text) ? "rtl" : "ltr";
    }
    if (el.getAttribute(FIELD_MARK) !== dir) el.setAttribute(FIELD_MARK, dir);
    /* native inputs honour the attribute for caret/selection behaviour */
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      if (el.getAttribute("dir") !== dir) el.setAttribute("dir", dir);
    }
  }

  function fieldRootOf(node) {
    if (!node || node.nodeType !== 1) return null;
    var el = node.closest ? node.closest(FIELD_SEL) : null;
    if (el) return el;
    /* rich editors: the caret may sit in a nested paragraph */
    var editable = node.isContentEditable ? node : null;
    while (editable && editable.parentElement && editable.parentElement.isContentEditable) {
      editable = editable.parentElement;
    }
    return editable && editable.getAttribute("contenteditable") !== "false" ? editable : null;
  }

  var SCAN_LEAF_SEL = LEAF_SEL;

  /* ------------------------------------------------------------------ */
  /* passes                                                             */
  /* ------------------------------------------------------------------ */

  var stats = { rtl: 0, fields: 0, scans: 0 };

  function processFields(root) {
    eachIn(root, FIELD_SEL, function (el) {
      updateField(el);
      stats.fields++;
    });
    eachIn(root, "select", updateSelect);
  }

  function processBlocks(root) {
    eachIn(root, BLOCK_SEL, consider);
  }

  function processLeaves(root) {
    eachIn(root, SCAN_LEAF_SEL, considerLeaf);
  }

  function processPres(root) {
    eachIn(root, "pre", considerPre);
  }

  function processAll() {
    stats.scans++;
    processBlocks(document);
    processPres(document);
    processLeaves(document);
    processFields(document);
    countRTL();
    return stats;
  }

  function processSubtree(root) {
    processBlocks(root);
    processPres(root);
    processLeaves(root);
  }

  function countRTL() {
    stats.rtl = document.querySelectorAll("[" + MARK + "='rtl']").length;
  }

  /* ------------------------------------------------------------------ */
  /* observer                                                           */
  /* ------------------------------------------------------------------ */

  var pending = [];
  var timer = null;

  function scheduleFrom(mutations) {
    var added = 0;
    for (var i = 0; i < mutations.length; i++) added += mutations[i].addedNodes.length;
    if (added > 120) {
      pending = null;
    } else if (pending) {
      for (var j = 0; j < mutations.length && pending.length < 200; j++) pending.push(mutations[j]);
    }
    if (timer) return;
    timer = setTimeout(flush, 45);
  }

  function flush() {
    timer = null;
    if (!pending) {
      processAll();
      return;
    }
    var batch = pending;
    pending = [];
    var roots = [];
    for (var i = 0; i < batch.length; i++) {
      var m = batch[i];
      if (m.type === "characterData") {
        var parent = m.target && m.target.parentElement;
        if (parent) roots.push(parent);
      } else {
        for (var k = 0; k < m.addedNodes.length; k++) {
          var node = m.addedNodes[k];
          if (node.nodeType === 1) roots.push(node);
        }
      }
    }
    /* grow each root to the block that owns it, so a streamed token re-checks
       the whole paragraph, not just the text node */
    var targets = [];
    for (var r = 0; r < roots.length; r++) {
      var el = roots[r];
      if (!el || el.nodeType !== 1) continue;
      var owner = el.closest ? el.closest(BLOCK_SEL + ",pre") : null;
      targets.push(owner || el);
    }
    if (!targets.length) {
      countRTL();
      return;
    }
    for (var t = 0; t < targets.length; t++) {
      var target = targets[t];
      if (target.tagName === "PRE") considerPre(target);
      else consider(target);
      processSubtree(target);
    }
    processFields(document);
    countRTL();
  }

  /* ------------------------------------------------------------------ */
  /* boot                                                               */
  /* ------------------------------------------------------------------ */

  function onInput(event) {
    var target = event.target;
    if (!target) return;
    if (target.tagName === "SELECT") {
      updateSelect(target);
      return;
    }
    var field = fieldRootOf(target);
    if (field) updateField(field);
  }

  function onFocus(event) {
    var field = fieldRootOf(event.target);
    if (field) updateField(field);
  }

  function boot() {
    if (!document.documentElement) {
      /* last resort: the document is not ready after all */
      setTimeout(boot, 50);
      return;
    }
    ensureStyles();
    processAll();

    var observer = new MutationObserver(scheduleFrom);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });

    document.addEventListener("input", onInput, true);
    document.addEventListener("keyup", onInput, true);
    document.addEventListener("compositionend", onInput, true);
    document.addEventListener("focusin", onFocus, true);

    /* the SPA replaces big chunks of the tree on navigation */
    window.addEventListener("popstate", function () {
      setTimeout(processAll, 120);
    });
    window.addEventListener("hashchange", function () {
      setTimeout(processAll, 120);
    });

    /* keep the stylesheet (and the font) alive if React swaps <head> */
    setInterval(function () {
      if (!document.getElementById(STYLE_ID)) ensureStyles();
    }, 2000);

    logWarn(
      "ready v" +
        VERSION +
        " font=" +
        FONT_FAMILY +
        " blocks=" +
        stats.rtl +
        " fields=" +
        stats.fields
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  /* debugging / test hook (isolated world only) */
  window.__perchRTL = {
    version: VERSION,
    rescan: processAll,
    stats: stats,
    hasRTL: hasRTL
  };
})();
