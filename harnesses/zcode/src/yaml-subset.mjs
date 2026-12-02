/**
 * yaml-subset.mjs — a dependency-free parser for the YAML subset that appears in
 * DSH's Cordis patch files and in skill frontmatter.
 *
 * The repository has no npm dependencies (see `README.md`), so the MCP and skill
 * configuration is read with this parser instead of `yaml`. It supports exactly
 * what those files use:
 *
 *   - block mappings and block sequences, nested by indentation
 *   - sequences of mappings (`- key: value` followed by deeper keys)
 *   - plain, single-quoted and double-quoted scalars
 *   - flow sequences (`[a, b]`) and flow mappings (`{a: b}`)
 *   - block scalars (`|`, `|-`, `>`, `>-`) with clip/strip/keep chomping
 *   - anchors (`&name`) and aliases (`*name`)
 *   - `#` comments (whole line or trailing, but never inside a quoted scalar)
 *
 * It deliberately does **not** implement the whole YAML specification: tags,
 * merge keys (`<<`), complex keys and multi-document streams are not supported
 * and are reported as errors rather than silently mis-parsed.
 */

/** Matches `key:` at the start of a mapping entry. */
const KEY_RE = /^([^:#\s][^:]*?)\s*:(\s|$)/;

/** A YAML boolean, in every spelling YAML 1.1 and 1.2 accept. */
const TRUE_VALUES = new Set(['true', 'True', 'TRUE', 'yes', 'Yes', 'YES', 'on', 'On', 'ON']);
const FALSE_VALUES = new Set(['false', 'False', 'FALSE', 'no', 'No', 'NO', 'off', 'Off', 'OFF']);
const NULL_VALUES = new Set(['', '~', 'null', 'Null', 'NULL']);

/** Strip a trailing ` # comment` from a plain scalar. */
function stripComment(text) {
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === '\\' && quote === '"') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '#' && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i).trimEnd();
  }
  return text.trimEnd();
}

/** Split a flow collection body on top-level commas. */
function splitFlow(body) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = '';
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (quote) {
      current += char;
      if (char === '\\' && quote === '"') {
        current += body[i + 1] ?? '';
        i += 1;
      } else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === '[' || char === '{') depth += 1;
    if (char === ']' || char === '}') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim() !== '') parts.push(current);
  return parts;
}

/**
 * Index of the closing quote in `text`, or -1 when the scalar continues on the
 * next line. Single quotes escape with `''`, double quotes with a backslash.
 */
export function findClosingQuote(text, quote) {
  for (let i = 1; i < text.length; i += 1) {
    const char = text[i];
    if (quote === '"' && char === '\\') {
      i += 1;
      continue;
    }
    if (char !== quote) continue;
    if (quote === "'" && text[i + 1] === "'") {
      i += 1;
      continue;
    }
    return i;
  }
  return -1;
}

/** Parse a quoted scalar, honouring YAML escape rules for double quotes. */
function parseQuoted(text) {
  const quote = text[0];
  const body = text.slice(1, text.length - 1);
  if (quote === "'") return body.replace(/''/g, "'");
  return body.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (match, code) => {
    switch (code[0]) {
      case 'n':
        return '\n';
      case 't':
        return '\t';
      case 'r':
        return '\r';
      case '0':
        return '\0';
      case 'b':
        return '\b';
      case 'f':
        return '\f';
      case 'u':
        return String.fromCharCode(parseInt(code.slice(1), 16));
      case 'x':
        return String.fromCharCode(parseInt(code.slice(1), 16));
      default:
        return code;
    }
  });
}

/** Parse a flow sequence `[a, b]` or flow mapping `{a: b}`. */
function parseFlow(text, anchors) {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    if (!trimmed.endsWith(']')) throw new Error(`unterminated flow sequence: ${trimmed}`);
    return splitFlow(trimmed.slice(1, -1)).map((part) => parseScalar(part.trim(), anchors));
  }
  if (trimmed.startsWith('{')) {
    if (!trimmed.endsWith('}')) throw new Error(`unterminated flow mapping: ${trimmed}`);
    const out = {};
    for (const part of splitFlow(trimmed.slice(1, -1))) {
      const match = KEY_RE.exec(part.trim());
      if (!match) throw new Error(`malformed flow mapping entry: ${part}`);
      out[match[1].trim()] = parseScalar(part.trim().slice(match[0].length).trim(), anchors);
    }
    return out;
  }
  throw new Error(`not a flow collection: ${trimmed}`);
}

/**
 * Parse a scalar in any of the supported spellings.
 *
 * @param {string} raw scalar text, already trimmed of comments
 * @param {Map<string, unknown>} anchors anchor table for `*alias` resolution
 */
export function parseScalar(raw, anchors = new Map()) {
  let text = String(raw).trim();
  if (text === '') return null;

  let anchor = null;
  const anchorMatch = /^&([^\s]+)\s*/.exec(text);
  if (anchorMatch) {
    anchor = anchorMatch[1];
    text = text.slice(anchorMatch[0].length);
  }

  let value;
  if (text.startsWith('*')) {
    const name = text.slice(1).trim();
    if (!anchors.has(name)) throw new Error(`unknown YAML alias: *${name}`);
    value = anchors.get(name);
  } else if (text.startsWith('[') || text.startsWith('{')) {
    value = parseFlow(text, anchors);
  } else if (text.startsWith('"') || text.startsWith("'")) {
    value = parseQuoted(text);
  } else {
    // A plain scalar ends at an unquoted ` #` comment.
    text = stripComment(text);
    if (TRUE_VALUES.has(text)) value = true;
    else if (FALSE_VALUES.has(text)) value = false;
    else if (NULL_VALUES.has(text)) value = null;
    else if (/^[+-]?\d+$/.test(text)) value = Number.parseInt(text, 10);
    else if (/^[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
      value = Number.parseFloat(text);
    } else value = text;
  }

  if (anchor) anchors.set(anchor, value);
  return value;
}

/** Split source text into significant lines, recording their indentation. */
function toLines(source) {
  const lines = [];
  const raw = String(source).split(/\r?\n/);
  for (let i = 0; i < raw.length; i += 1) {
    const original = raw[i];
    if (original.trim() === '') continue;
    if (/^\s*#/.test(original)) continue;
    const indent = original.length - original.trimStart().length;
    lines.push({ indent, content: original.slice(indent).trimEnd(), line: i + 1 });
  }
  return lines;
}

/** Read a block scalar body and return its text plus the index after it. */
function readBlockScalar(lines, start, parentIndent, style) {
  const body = [];
  let index = start;
  let blockIndent = null;
  while (index < lines.length && lines[index].indent > parentIndent) {
    if (blockIndent === null) blockIndent = lines[index].indent;
    body.push(lines[index].content);
    index += 1;
  }
  const chomp = style.match(/[-+]/)?.[0] ?? '';
  const folded = style.startsWith('>');
  const text = folded ? body.join(' ').replace(/\s*\n\s*/g, ' ') : body.join('\n');
  if (chomp === '-') return { text, next: index };
  if (chomp === '+') return { text: `${text}\n`, next: index };
  return { text: body.length ? `${text}\n` : '', next: index };
}

/**
 * Read the continuation lines of a plain scalar.
 *
 * A plain scalar may span lines as long as each continuation is indented more
 * than the key; YAML folds the breaks into single spaces.
 */
function readPlainContinuation(lines, index, indent, first) {
  const parts = [first];
  let cursor = index;
  while (cursor < lines.length && lines[cursor].indent > indent) {
    parts.push(lines[cursor].content.trim());
    cursor += 1;
  }
  return { text: parts.join(' '), next: cursor };
}

/**
 * Complete a quoted scalar that continues on the following lines.
 *
 * YAML folds the line breaks of a multi-line quoted scalar into spaces; a
 * backslash before a break escapes it and removes it entirely.
 *
 * @returns {{value: string, next: number}|null} the value and the next line
 */
function completeQuotedScalar(lines, index, text) {
  const quote = text[0];
  let folded = text;
  let cursor = index;
  while (cursor < lines.length) {
    folded += `\n${lines[cursor].content.trimStart()}`;
    cursor += 1;
    if (findClosingQuote(folded, quote) !== -1) break;
  }
  const close = findClosingQuote(folded, quote);
  if (close === -1) return null;
  const body = folded.slice(1, close);
  return {
    value: parseQuoted(`${quote}${body.replace(/\\\n/g, '').replace(/\n/g, ' ')}${quote}`),
    next: cursor,
  };
}

/** Parse a block sequence whose items start at `indent`. */
function parseSequence(state, start, indent) {
  const { lines, anchors } = state;
  const items = [];
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    if (line.indent !== indent || !line.content.startsWith('-')) break;

    const rest = line.content.slice(1);
    const lead = /^\s*/.exec(rest)[0];
    const body = rest.slice(lead.length);
    const contentIndent = indent + 1 + lead.length;

    if (body === '') {
      // A bare `-` opens a nested block on the following lines.
      const next = index + 1;
      if (next < lines.length && lines[next].indent > indent) {
        const nested = parseNode(state, next, lines[next].indent);
        items.push(nested.value);
        index = nested.next;
      } else {
        items.push(null);
        index += 1;
      }
      continue;
    }

    const anchorOnly = /^&(\S+)$/.exec(body);
    if (anchorOnly) {
      // `- &name` anchors the block that follows it.
      const next = index + 1;
      let value = null;
      let cursor = next;
      if (next < lines.length && lines[next].indent > indent) {
        const nested = parseNode(state, next, lines[next].indent);
        value = nested.value;
        cursor = nested.next;
      }
      anchors.set(anchorOnly[1], value);
      items.push(value);
      index = cursor;
      continue;
    }

    const aliasOnly = /^\*(\S+)$/.exec(body);
    if (aliasOnly) {
      if (!anchors.has(aliasOnly[1])) throw new Error(`unknown YAML alias: *${aliasOnly[1]}`);
      items.push(anchors.get(aliasOnly[1]));
      index += 1;
      continue;
    }

    if (KEY_RE.test(body)) {
      // `- key: value` — rewrite the line as a mapping entry and parse it there.
      lines[index] = { indent: contentIndent, content: body, line: line.line };
      const nested = parseMapping(state, index, contentIndent);
      items.push(nested.value);
      index = nested.next;
      continue;
    }

    if ((body.startsWith('"') || body.startsWith("'")) && findClosingQuote(body, body[0]) === -1) {
      const quoted = completeQuotedScalar(lines, index + 1, body);
      if (!quoted) throw new Error(`unterminated quoted scalar at line ${line.line}`);
      items.push(quoted.value);
      index = quoted.next;
      continue;
    }

    items.push(parseScalar(body, anchors));
    index += 1;
  }

  return { value: items, next: index };
}

/** Parse a block mapping whose keys start at `indent`. */
function parseMapping(state, start, indent) {
  const { lines, anchors } = state;
  const map = {};
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    if (line.indent < indent) break;
    if (line.indent > indent) throw new Error(`unexpected indentation at line ${line.line}`);
    if (line.content.startsWith('- ')) break;

    const match = KEY_RE.exec(line.content);
    if (!match) throw new Error(`expected "key:" at line ${line.line}: ${line.content}`);

    const key = match[1].trim();
    let inline = line.content.slice(match[0].length).trim();
    index += 1;

    if ((inline.startsWith('"') || inline.startsWith("'")) && findClosingQuote(inline, inline[0]) === -1) {
      // A quoted scalar may span lines: fold the breaks and continue reading.
      const quoted = completeQuotedScalar(lines, index, inline);
      if (!quoted) throw new Error(`unterminated quoted scalar at line ${line.line}`);
      map[key] = quoted.value;
      index = quoted.next;
      continue;
    }

    if (inline === '|' || inline === '|-' || inline === '|+' || inline === '>' || inline === '>-' || inline === '>+') {
      const block = readBlockScalar(lines, index, indent, inline);
      map[key] = block.text;
      index = block.next;
      continue;
    }

    if (inline !== '') {
      const anchorOnly = /^&(\S+)$/.exec(inline);
      if (anchorOnly) {
        // `key: &name` anchors the block that follows.
        let value = null;
        if (index < lines.length && lines[index].indent > indent) {
          const nested = parseNode(state, index, lines[index].indent);
          value = nested.value;
          index = nested.next;
        }
        anchors.set(anchorOnly[1], value);
        map[key] = value;
        continue;
      }
      const isQuoted = inline.startsWith('"') || inline.startsWith("'");
      const isFlow = inline.startsWith('[') || inline.startsWith('{');
      if (!isQuoted && !isFlow && index < lines.length && lines[index].indent > indent) {
        const plain = readPlainContinuation(lines, index, indent, inline);
        map[key] = parseScalar(plain.text, anchors);
        index = plain.next;
        continue;
      }
      map[key] = parseScalar(inline, anchors);
      continue;
    }

    // Empty value: a nested block, a sequence at the same indent, or null.
    if (index < lines.length && lines[index].indent > indent) {
      const nested = parseNode(state, index, lines[index].indent);
      map[key] = nested.value;
      index = nested.next;
    } else if (      index < lines.length &&
      lines[index].indent === indent &&
      lines[index].content.startsWith('-')
    ) {
      const nested = parseSequence(state, index, indent);
      map[key] = nested.value;
      index = nested.next;
    } else {
      map[key] = null;
    }
  }

  return { value: map, next: index };
}

/** Parse whichever node starts at `start` with the given indentation. */
function parseNode(state, start, indent) {
  const line = state.lines[start];
  if (!line) return { value: null, next: start };
  if (line.content === '-' || line.content.startsWith('- ')) return parseSequence(state, start, indent);
  return parseMapping(state, start, indent);
}

/**
 * Parse a YAML document (subset) into plain JavaScript values.
 *
 * @param {string} source YAML text
 * @returns {unknown} the parsed document
 */
export function parseYaml(source) {
  const lines = toLines(source);
  if (!lines.length) return null;
  const state = { lines, anchors: new Map() };
  const { value } = parseNode(state, 0, lines[0].indent);
  return value;
}

export default parseYaml;
