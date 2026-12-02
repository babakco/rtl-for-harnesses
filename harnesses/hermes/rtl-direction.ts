// rtl-direction.ts — custom fork (Hermes-RTL, v0.23 layout).
//
// Problem: `unicode-bidi: plaintext` resolves a paragraph's direction from its
// FIRST strong character, so "Hello سلام" renders LTR. Requirement: any block
// containing even one Persian/Arabic word must render RTL, regardless of which
// word comes first. CSS cannot match on text content, so this observer sets
// `dir` explicitly per block.
//
// CRITICAL (verified in headless Chromium 2026-09-04): `unicode-bidi:
// plaintext` IGNORES the `direction` property for paragraph base direction,
// so `dir=rtl` alone on a plaintext element still renders LTR. The observer
// therefore pairs every `dir` with inline `unicode-bidi: normal`, which beats
// the stylesheet plaintext and lets `dir` govern. Verified matrix:
//   plaintext            -> LTR | dir=rtl + plaintext -> LTR (broken)
//   dir=rtl + normal     -> RTL | dir=rtl alone       -> RTL | plain EN -> LTR
//
//   - assistant blocks (p, li, h1-h6, blockquote, td, th, figcaption) and the
//     list boxes (ul/ol, so Persian bullets and indents sit on the right):
//     exact per-block dir.
//   - user message spans (`aui_user-inline-text`, whitespace-pre-line where
//     each line is its own bidi paragraph): whole-span dir when Persian is
//     present anywhere (per-line granularity is impossible without breaking
//     React's DOM ownership).
//   - code/fences/tool output (`pre`, `code`, code-card, tool-block,
//     file-diff-panel, user-fence, katex): never touched, stay LTR.
//   - composer editor root (`composer-rich-input`): the editor is flat text +
//     <br> + chips (no per-line blocks), so the WHOLE editor flips to RTL when
//     Persian appears anywhere in it, else LTR. Empty editor: dir removed.
//
// v0.23 layout: the app now ships Appearance → Text direction. When the reader
// picks rtl/ltr there, that explicit choice wins — the app stamps `dir` itself
// and this observer follows the same value (never fights it). Only `auto`
// (the default, stored as absence) gets presence-based resolution.
//
// Only {childList, characterData} are observed (never attributes), so setting
// `dir` cannot retrigger the observer. Targets are flushed on rAF.
import { $textDirection } from '@/store/text-direction'

const FA_RE = /\p{Script=Arabic}/u

/* __HERMES_RTL_DIRECTION__ */

const BLOCK_SELECTOR = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,figcaption,ul,ol'

const SCOPE_SELECTOR =
  "[data-slot='aui_assistant-message-content'],[data-slot='aui_user-message-text']"

const USER_SPAN_SELECTOR = "[data-slot='aui_user-inline-text']"
const COMPOSER_SELECTOR = "[data-slot='composer-rich-input']"

const EXCLUDE_SELECTOR =
  'pre,code,[data-slot=\'code-card\'],[data-slot=\'tool-block\'],' +
  "[data-slot='file-diff-panel'],[data-slot='aui_user-fence']," +
  "[data-slot='aui_user-inline-code'],.katex"

/** The reader's explicit Text direction, or null while it is `auto`. */
let forced: 'ltr' | 'rtl' | null = null

function readForced(): 'ltr' | 'rtl' | null {
  if (typeof localStorage === 'undefined') {
    return null
  }

  try {
    const raw = localStorage.getItem('hermes.desktop.textDirection')

    return raw === 'rtl' || raw === 'ltr' ? raw : null
  } catch {
    return null
  }
}

function inScope(el: Element): boolean {
  return !!el.closest(SCOPE_SELECTOR)
}

function excluded(el: Element): boolean {
  return !!el.closest(EXCLUDE_SELECTOR)
}

function wantDir(el: Element): 'rtl' | 'ltr' | null {
  if (!inScope(el) || excluded(el)) {
    return null
  }

  if (forced) {
    return forced
  }

  const text = el.textContent ?? ''

  if (!text.trim()) {
    return null
  }

  return FA_RE.test(text) ? 'rtl' : 'ltr'
}

function forceDir(el: Element, want: 'rtl' | 'ltr'): void {
  // dir alone is neutered by stylesheet `plaintext` -> pair with inline normal.
  if (el.getAttribute('dir') !== want) {
    el.setAttribute('dir', want)
  }

  if (el instanceof HTMLElement && el.style.unicodeBidi !== 'normal') {
    el.style.unicodeBidi = 'normal'
  }
}

function fixElement(el: Element): void {
  const want = wantDir(el)

  if (want !== null) {
    forceDir(el, want)
  }
}

function fixComposer(root: Element): void {
  // Whole-editor rule: any Persian anywhere -> RTL, else LTR.
  // Empty editor -> remove dir (back to default).
  if (forced) {
    forceDir(root, forced)

    return
  }

  const text = root.textContent ?? ''

  if (!text.trim()) {
    if (root.hasAttribute('dir')) {
      root.removeAttribute('dir')
    }

    if (root instanceof HTMLElement) {
      root.style.removeProperty('unicode-bidi')
    }

    return
  }

  forceDir(root, FA_RE.test(text) ? 'rtl' : 'ltr')
}

function fixSubtree(root: Element): void {
  if (root.matches(BLOCK_SELECTOR) || root.matches(USER_SPAN_SELECTOR)) {
    fixElement(root)
  }

  if (root.matches(COMPOSER_SELECTOR)) {
    fixComposer(root)
  }

  const blocks = root.querySelectorAll(
    `${BLOCK_SELECTOR},${USER_SPAN_SELECTOR},${COMPOSER_SELECTOR}`
  )

  for (const el of blocks) {
    if (el.matches(COMPOSER_SELECTOR)) {
      fixComposer(el)
    } else {
      fixElement(el)
    }
  }
}

function fixComposerFor(node: Node): void {
  const el = node instanceof Element ? node : node.parentElement
  const composer = el?.closest(COMPOSER_SELECTOR) ?? null

  if (composer) {
    fixComposer(composer)
  }
}

const pending = new Set<Node>()
let scheduled = false

function flush(): void {
  scheduled = false

  for (const node of pending) {
    if (!node.isConnected) {
      continue
    }

    if (node instanceof CharacterData) {
      const block = node.parentElement?.closest(`${BLOCK_SELECTOR},${USER_SPAN_SELECTOR}`) ?? null

      if (block) {
        fixElement(block)
      } else {
        fixComposerFor(node)
      }
    } else if (node instanceof Element) {
      fixSubtree(node)
      fixComposerFor(node)
    }
  }

  pending.clear()
}

function schedule(): void {
  if (scheduled) {
    return
  }

  scheduled = true
  requestAnimationFrame(flush)
}

function installRtlDirectionObserver(): void {
  if (typeof document === 'undefined') {
    return
  }

  forced = readForced()
  // The reader's Text direction choice re-resolves every visible block.
  $textDirection.subscribe(direction => {
    const next = direction === 'rtl' || direction === 'ltr' ? direction : null

    if (next === forced) {
      return
    }

    forced = next
    fixSubtree(document.documentElement)
  })
  // Initial pass over already-rendered content.
  fixSubtree(document.documentElement)

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element || node instanceof CharacterData) {
            pending.add(node)
          }
        }
      } else if (mutation.type === 'characterData') {
        pending.add(mutation.target)
      }
    }

    if (pending.size > 0) {schedule()}
  })

  observer.observe(document.documentElement, {
    childList: true,
    characterData: true,
    subtree: true
  })
  console.info('[hermes-rtl] paragraph direction observer active')
}

installRtlDirectionObserver()
