/* ---------------------------------------------------------------------------
 * autoclaw-rtl.js — AutoClaw RTL direction engine
 *
 * Contract
 * --------
 * A paragraph renders RTL when *anywhere* inside it there is at least one
 * Arabic-script character — even when the paragraph opens with English words,
 * numbers or punctuation. CSS cannot express that: `dir=auto` and
 * `unicode-bidi: plaintext` both key off the *first strong* character, so
 * "API docs: این روش کار می‌کند" would stay LTR. Hence this pass, which
 * decides per block and writes a real `dir` attribute.
 *
 * Where it applies (exactly the three surfaces the patch targets)
 * --------------------------------------------------------------
 *   1. the composer (the textarea you type into)
 *   2. the answer/message surface (.markdown-body blocks, .msg-block-text)
 *   3. the file preview pane — markdown files are rendered through the same
 *      markdown renderer, so the same rules cover them
 *
 * What it never touches
 * ---------------------
 * Code, terminals, math and the source viewer. Reordering them is never
 * correct and is the quickest way to make a patch look broken.
 *
 * How it stays cheap
 * ------------------
 * No getComputedStyle anywhere: ownership is a static tag test. A
 * MutationObserver re-runs the pass over only the mutated subtree, so
 * streaming assistant output flips to RTL as it arrives.
 * ------------------------------------------------------------------------- */

(function () {
  'use strict';

  if (window.__AUTOCLAW_RTL_INSTALLED__) return;
  window.__AUTOCLAW_RTL_INSTALLED__ = true;

  /* Arabic, Arabic Supplement, Arabic Extended-A, Arabic Presentation Forms-A
     and -B. The presentation forms matter because text sometimes arrives
     pre-shaped from copy/paste or from office/PDF conversion. */
  var SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

  var CONFIG = {
    /* Low-frequency revalidation for nodes the app reuses without a mutation
       we observed. Cheap: one tree walk over the content roots. */
    sweepIntervalMs: 2500
  };

  /* Content surfaces. The engine deliberately does not sweep the whole
     document: only the composer, the answer stream and the file preview are
     in scope, so the rest of the chrome keeps its LTR layout. */
  var CONTENT_ROOT_SELECTOR = [
    '.markdown-body',
    '.msg-block-text',
    '.artifact-preview-pane__document',
    '.artifact-preview-pane__file-body',
    '.zwork-markdown-table-scroll'
  ].join(',');

  /* Elements that own a "paragraph" for direction purposes. Inline tags
     (span, a, b, strong, em, code) are deliberately absent: their text merges
     into the surrounding block, which is the granularity the contract asks
     for. `table`/`tr` are absent too — flipping a whole table reorders its
     columns, so cells are decided one by one instead. */
  var BLOCK_TAGS = new Set([
    'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE',
    'DD', 'DT', 'FIGCAPTION', 'SUMMARY', 'TD', 'TH', 'CAPTION',
    'LABEL', 'LEGEND', 'DETAILS', 'ADDRESS'
  ]);

  /* Never touched, whatever their content: rendered by engines that own their
     own bidi (KaTeX, Monaco, xterm) or are code payloads. */
  var FORCE_LTR_SELECTOR = [
    'pre', 'code', 'kbd', 'samp', 'tt', 'var',
    '.katex', '.katex-display', '.math',
    '.monaco-editor', '.monaco-diff-editor',
    '.xterm', '.xterm-screen', '.xterm-rows',
    '[data-source-code-view]', '[data-source-gutter]',
    '[data-source-language]'
  ].join(',');

  var FORCE_LTR_TAGS = new Set(['PRE', 'CODE', 'KBD', 'SAMP', 'TT', 'VAR']);

  var CONTROL_SELECTOR = 'textarea, input[type="text"], input[type="search"], [contenteditable="true"]';

  var owned = new WeakSet(); /* elements whose dir this file authored */

  function isDisabled() {
    return window.__AUTOCLAW_RTL_DISABLED__ === true;
  }

  /* ------------------------------------------------------------------ */
  /* element helpers                                                     */
  /* ------------------------------------------------------------------ */

  function asElement(node) {
    return node && node.nodeType === 1 ? node : null;
  }

  /* A div only owns a paragraph when it directly holds text. Anything else is
     layout scaffolding, and flipping it would mirror the surrounding chrome. */
  function hasDirectText(el) {
    for (var i = 0; i < el.childNodes.length; i++) {
      var child = el.childNodes[i];
      if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim()) return true;
    }
    return false;
  }

  function isBlockOwner(el) {
    if (!el || el.nodeType !== 1) return false;
    if (FORCE_LTR_TAGS.has(el.tagName)) return false;
    if (el.closest(FORCE_LTR_SELECTOR)) return false;
    if (BLOCK_TAGS.has(el.tagName)) return true;
    if (el.tagName === 'DIV') return hasDirectText(el);
    return false;
  }

  /* Walks up to the nearest block that owns `textNode`, stopping at `root`. */
  function ownerOf(textNode, root) {
    var el = textNode.parentElement;
    while (el) {
      if (isBlockOwner(el)) return el;
      if (el === root) break;
      el = el.parentElement;
    }
    return null;
  }

  function setDirection(el, direction) {
    if (!el) return;
    if (direction === 'rtl') {
      if (el.getAttribute('dir') !== 'rtl') el.setAttribute('dir', 'rtl');
      owned.add(el);
      return;
    }
    /* Only clear a dir value we wrote; an app-authored dir is left alone. */
    if (owned.has(el)) {
      el.removeAttribute('dir');
      owned.delete(el);
    }
  }

  /* ------------------------------------------------------------------ */
  /* the sweep                                                           */
  /* ------------------------------------------------------------------ */

  function getWalker(root) {
    return document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var parent = node.parentElement;
        if (parent && parent.closest(FORCE_LTR_SELECTOR)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
  }

  /**
   * Walk `root`, group its text nodes by owning block, then set dir on each
   * block according to whether it holds any Arabic-script character.
   * @param {Element} root subtree to process
   */
  function sweep(root) {
    if (isDisabled()) return;
    var scope = asElement(root);
    if (!scope || !scope.isConnected) return;

    var blockState = new Map(); /* owner -> hasScript */

    var walker = getWalker(scope);
    var node;
    while ((node = walker.nextNode())) {
      var owner = ownerOf(node, scope);
      if (!owner) continue;
      if (blockState.get(owner) === true) continue; /* already Persian */
      if (SCRIPT_RE.test(node.nodeValue)) blockState.set(owner, true);
      else if (blockState.get(owner) === undefined) blockState.set(owner, false);
    }

    blockState.forEach(function (hasScript, owner) {
      setDirection(owner, hasScript ? 'rtl' : 'ltr');
      /* A Persian list item wants its bullets on the right as well. */
      if (hasScript && owner.tagName === 'LI') {
        var list = owner.parentElement;
        if (list && (list.tagName === 'UL' || list.tagName === 'OL')) {
          setDirection(list, 'rtl');
        }
      }
    });
  }

  function sweepRoots() {
    if (isDisabled()) return;
    var roots = document.querySelectorAll(CONTENT_ROOT_SELECTOR);
    for (var i = 0; i < roots.length; i++) sweep(roots[i]);
  }

  /* ------------------------------------------------------------------ */
  /* composer                                                            */
  /* ------------------------------------------------------------------ */

  function fieldValue(field) {
    if (field.tagName === 'TEXTAREA' || field.tagName === 'INPUT') return field.value || '';
    return field.textContent || '';
  }

  function syncField(field) {
    if (isDisabled() || !field) return;
    var value = fieldValue(field);
    if (!value) {
      /* Before anything is typed a Persian placeholder decides the caret side. */
      var placeholder = field.getAttribute('placeholder') || '';
      setDirection(field, SCRIPT_RE.test(placeholder) ? 'rtl' : 'ltr');
      return;
    }
    setDirection(field, SCRIPT_RE.test(value) ? 'rtl' : 'ltr');
  }

  function syncFields() {
    if (isDisabled()) return;
    var fields = document.querySelectorAll(CONTROL_SELECTOR);
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].closest(FORCE_LTR_SELECTOR)) continue;
      syncField(fields[i]);
    }
  }

  function handleControlEvent(event) {
    var target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    if (!target.matches(CONTROL_SELECTOR)) return;
    if (target.closest(FORCE_LTR_SELECTOR)) return;
    syncField(target);
  }

  /* ------------------------------------------------------------------ */
  /* wiring                                                              */
  /* ------------------------------------------------------------------ */

  function installObserver() {
    var pending = new Set();
    var scheduled = false;

    function flush() {
      scheduled = false;
      var roots = Array.from(pending);
      pending.clear();
      for (var i = 0; i < roots.length; i++) {
        var root = roots[i];
        if (!root.isConnected) continue;
        sweep(root);
      }
      syncFields();
    }

    function schedule(node) {
      var el = asElement(node);
      if (!el) el = node && node.parentElement ? node.parentElement : null;
      if (!el) return;
      /* Climb to the enclosing content root so one mutation does not force a
         walk of a leaf span. */
      var root = el.closest(CONTENT_ROOT_SELECTOR) || el;
      pending.add(root);
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(flush);
      }
    }

    var observer = new MutationObserver(function (records) {
      if (isDisabled()) return;
      for (var i = 0; i < records.length; i++) {
        var record = records[i];
        if (record.type === 'characterData') {
          schedule(record.target);
        } else if (record.type === 'childList') {
          for (var j = 0; j < record.addedNodes.length; j++) schedule(record.addedNodes[j]);
          /* A removed subtree may have held the last Persian character in its
             block, so re-check the parent as well. */
          if (record.removedNodes.length && record.target) schedule(record.target);
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });

    return observer;
  }

  function start() {
    sweepRoots();
    syncFields();
    installObserver();

    /* Capture phase so the direction is correct before the app reacts. */
    document.addEventListener('input', handleControlEvent, true);
    document.addEventListener('change', handleControlEvent, true);
    document.addEventListener('compositionend', handleControlEvent, true);
    document.addEventListener('paste', function () {
      setTimeout(syncFields, 0);
    }, true);

    setInterval(function () {
      if (!isDisabled()) {
        sweepRoots();
        syncFields();
      }
    }, CONFIG.sweepIntervalMs);

    window.addEventListener('focus', function () {
      if (!isDisabled()) {
        sweepRoots();
        syncFields();
      }
    });

    document.documentElement.setAttribute('data-autoclaw-rtl', 'on');
  }

  if (document.body) {
    start();
  } else {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  }
})();
