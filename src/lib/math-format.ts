/**
 * Real Mathematical Formatting Engine (No raw LaTeX delimiters/commands or broken signs).
 * Converts raw LaTeX, Unicode math, powers, subscripts, fractions, sums, limits,
 * and markdown into clean structured tokens rendered as real HTML <sup>/<sub>/fractions.
 */

export type InlineMathToken =
  | { kind: "text"; value: string }
  | { kind: "strong"; children: InlineMathToken[] }
  | { kind: "code"; value: string }
  | { kind: "sup"; children: InlineMathToken[] }
  | { kind: "sub"; children: InlineMathToken[] }
  | { kind: "frac"; num: InlineMathToken[]; den: InlineMathToken[] }
  | { kind: "sqrt"; children: InlineMathToken[] };

export type RichBlock =
  | { kind: "code"; lang: string; content: string }
  | { kind: "heading"; level: number; tokens: InlineMathToken[] }
  | { kind: "ul"; items: InlineMathToken[][] }
  | { kind: "ol"; items: InlineMathToken[][] }
  | { kind: "table"; headers: InlineMathToken[][]; rows: InlineMathToken[][][] }
  | { kind: "paragraph"; tokens: InlineMathToken[] };

const STAGE_DIRECTION_RE =
  /(?:\*(?:adjusts?|pushes?\s+up|pushes?|fixes?|taps?|polishes?|tilts?|raises?|smiles?|grins?|nods?|chuckles?|thinks?|ponders?|winks?|clears?\s+throat|leans?\s+in|points?\s+at)[^*\n]{0,45}\*|\((?:adjusts?|pushes?\s+up|smiles?|nods?|chuckles?|winks?)[^)\n]{0,40}\))/gi;

const LATEX_SYMBOL_MAP: Record<string, string> = {
  // Big-O / Asymptotic & Greek Upper
  Theta: "Θ",
  Omega: "Ω",
  Omicron: "Ο",
  Delta: "Δ",
  Sigma: "Σ",
  Pi: "Π",
  Lambda: "Λ",
  Gamma: "Γ",
  Phi: "Φ",
  Psi: "Ψ",
  Xi: "Ξ",
  // Greek Lower
  theta: "θ",
  omega: "ω",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  // Operators & Calculus
  sum: "∑",
  prod: "∏",
  int: "∫",
  iint: "∬",
  oint: "∮",
  infty: "∞",
  partial: "∂",
  nabla: "∇",
  times: "×",
  cdot: "·",
  cdots: "⋯",
  ldots: "…",
  dots: "…",
  div: "÷",
  pm: "±",
  mp: "∓",
  ast: "∗",
  star: "⋆",
  circ: "∘",
  oplus: "⊕",
  otimes: "⊗",
  // Comparisons & Sets & Logic
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  propto: "∝",
  ll: "≪",
  gg: "≫",
  in: "∈",
  notin: "∉",
  ni: "∋",
  subset: "⊂",
  subseteq: "⊆",
  supset: "⊃",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  setminus: "∖",
  emptyset: "∅",
  varnothing: "∅",
  forall: "∀",
  exists: "∃",
  neg: "¬",
  lnot: "¬",
  land: "∧",
  wedge: "∧",
  lor: "∨",
  vee: "∨",
  // Arrows
  to: "→",
  rightarrow: "→",
  longrightarrow: "→",
  leftarrow: "←",
  longleftarrow: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  implies: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  iff: "⇔",
  mapsto: "↦",
  // Delimiters & Misc
  lfloor: "⌊",
  rfloor: "⌋",
  lceil: "⌈",
  rceil: "⌉",
  langle: "⟨",
  rangle: "⟩",
  vert: "|",
  mid: "|",
  parallel: "∥",
  perp: "⊥",
  angle: "∠",
  degree: "°",
  prime: "′",
  therefore: "∴",
  because: "∵",
  // Functions
  log: "log",
  ln: "ln",
  lg: "lg",
  exp: "exp",
  sin: "sin",
  cos: "cos",
  tan: "tan",
  cot: "cot",
  sec: "sec",
  csc: "csc",
  arcsin: "arcsin",
  arccos: "arccos",
  arctan: "arctan",
  sinh: "sinh",
  cosh: "cosh",
  tanh: "tanh",
  lim: "lim",
  sup: "sup",
  inf: "inf",
  max: "max",
  min: "min",
  arg: "arg",
  det: "det",
  dim: "dim",
  rank: "rank",
  ker: "ker",
  gcd: "gcd",
  lcm: "lcm",
  mod: " mod ",
  bmod: " mod ",
  pmod: " mod ",
};

const BLACKBOARD_MAP: Record<string, string> = {
  R: "ℝ",
  N: "ℕ",
  Z: "ℤ",
  Q: "ℚ",
  C: "ℂ",
  F: "𝔽",
  P: "ℙ",
  E: "𝔼",
};

/**
 * Finds the matching closing brace index starting from the opening `{` at `openIdx`.
 */
function findMatchingBrace(str: string, openIdx: number): number {
  if (str[openIdx] !== "{") return -1;
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === "{") depth++;
    else if (str[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Unwraps `\text{...}`, `\mathrm{...}`, `\mathbf{...}`, `\mathbb{...}`, `\overline{...}`, etc.
 */
function unwrapLatexTextWrappers(input: string): string {
  let out = input;

  // \mathbb{R} -> ℝ
  out = out.replace(/\\mathbb\{([A-Za-z])\}/g, (_, ch: string) => BLACKBOARD_MAP[ch] || ch);

  // \binom{n}{k} -> C(n, k)
  let safety = 0;
  while (/\\(?:d?t?binom)\{/.test(out) && safety++ < 20) {
    const match = /\\(?:d?t?binom)\{/.exec(out);
    if (!match) break;
    const start = match.index;
    const open1 = start + match[0].length - 1;
    const close1 = findMatchingBrace(out, open1);
    if (close1 === -1 || out[close1 + 1] !== "{") break;
    const close2 = findMatchingBrace(out, close1 + 1);
    if (close2 === -1) break;
    const a = out.slice(open1 + 1, close1);
    const b = out.slice(close1 + 2, close2);
    out = out.slice(0, start) + `C(${a}, ${b})` + out.slice(close2 + 1);
  }

  // \text{...}, \mathrm{...}, \mathbf{...}, \mathit{...}, \operatorname{...}, \mathcal{...}, \boldsymbol{...}
  const wrapperRe =
    /\\(?:text|textbf|textit|textrm|mathrm|mathbf|mathit|mathsf|mathtt|mathcal|mathfrak|operatorname|boldsymbol|mbox|hbox|displaystyle)\s*\{/;
  safety = 0;
  while (wrapperRe.test(out) && safety++ < 60) {
    const m = wrapperRe.exec(out);
    if (!m) break;
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findMatchingBrace(out, openIdx);
    if (closeIdx === -1) break;
    const inner = out.slice(openIdx + 1, closeIdx);
    out = out.slice(0, m.index) + inner + out.slice(closeIdx + 1);
  }

  // \overline{x} / \bar{x} / \hat{x} / \vec{v}
  out = out
    .replace(/\\(?:overline|bar)\{([^{}]+)\}/g, "$1\u0304")
    .replace(/\\hat\{([^{}]+)\}/g, "$1\u0302")
    .replace(/\\vec\{([^{}]+)\}/g, "$1\u20D7")
    .replace(/\\tilde\{([^{}]+)\}/g, "$1\u0303");

  return out;
}

/**
 * Strips raw LaTeX delimiters, stage directions, broken carets, and converts LaTeX commands
 * (except \frac and \sqrt which are parsed structurally into React nodes).
 */
export function normalizeMathText(raw: string): string {
  if (!raw) return "";
  let s = raw.replace(/\r\n/g, "\n");

  // 1. Remove narrative stage directions (*adjusts glasses*, etc.)
  s = s.replace(STAGE_DIRECTION_RE, "");

  // 2. Strip LaTeX math delimiters: $$...$$, $...$, \[...\], \(...\)
  s = s
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, inner: string) => inner.trim())
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner: string) => inner.trim())
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner: string) => inner.trim())
    // Inline $...$ (avoid matching currency like $50 followed by space/punctuation without closing $)
    .replace(/\$([^$\n]+?)\$/g, (_, inner: string) => inner.trim());

  // 3. Remove sizing/spacing/environment noise
  s = s
    .replace(/\\(?:left|right|big|Big|bigg|Bigg|limits|nolimits|displaystyle|textstyle)\b/g, "")
    .replace(/\\(?:quad|qquad)\b/g, "  ")
    .replace(/\\[,;:!]/g, " ")
    .replace(/\\begin\{(?:aligned|align\*?|equation\*?|gather\*?|cases)\}/g, "")
    .replace(/\\end\{(?:aligned|align\*?|equation\*?|gather\*?|cases)\}/g, "")
    .replace(/\\(?:\{|\})/g, (m) => m[1])
    .replace(/\s*&\s*/g, " ")
    .replace(/\\\\/g, "\n");

  // 4. Unwrap \text{...}, \mathrm{...}, \mathbb{...}, \binom{...}{...}
  s = unwrapLatexTextWrappers(s);

  // 5. Normalize \dfrac / \tfrac to \frac so the structural parser handles them uniformly
  s = s.replace(/\\[dt]frac\b/g, "\\frac");

  // 6. Replace LaTeX commands with Unicode math symbols (keeping \frac and \sqrt for AST parsing)
  s = s.replace(/\\([A-Za-z]+)/g, (full, cmd: string) => {
    if (cmd === "frac" || cmd === "sqrt") return full;
    if (cmd in LATEX_SYMBOL_MAP) return LATEX_SYMBOL_MAP[cmd];
    return cmd;
  });

  // 7. Fix broken repeated carets (^^ -> ^) and stray unescaped $ signs in math
  s = s.replace(/\^{2,}/g, "^").replace(/_{2,}/g, "_");

  // 8. Clean stray orphan $ delimiters left behind by malformed LLM output
  s = s.replace(/\$(?=[A-Za-z0-9(\\\-ΘΩΟ∑∏√αβγθλμπ])/g, "").replace(/(?<=[A-Za-z0-9)\]}])\$/g, "");

  // 9. Clean extra spaces left from stage direction stripping
  s = s.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n");

  return s.trim();
}

/**
 * Parses an inline string (already normalized) into structured React-renderable math tokens
 * supporting: `code`, **bold**, \frac{a}{b}, \sqrt{x}, x^{a+b}, x^2, x_{i,j}, log_2 n.
 */
export function parseInlineMathTokens(input: string, depth = 0): InlineMathToken[] {
  if (!input) return [];
  if (depth > 8) return [{ kind: "text", value: input }];

  const tokens: InlineMathToken[] = [];
  let textBuf = "";

  const flushText = () => {
    if (textBuf) {
      tokens.push({ kind: "text", value: textBuf });
      textBuf = "";
    }
  };

  let i = 0;
  while (i < input.length) {
    // 1. Inline `code`
    if (input[i] === "`") {
      const end = input.indexOf("`", i + 1);
      if (end !== -1) {
        flushText();
        tokens.push({ kind: "code", value: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2. Bold **...** (clean unmatched ** instead of leaving broken stars)
    if (input[i] === "*" && input[i + 1] === "*") {
      const end = input.indexOf("**", i + 2);
      if (end !== -1 && end > i + 2) {
        flushText();
        const inner = input.slice(i + 2, end);
        tokens.push({ kind: "strong", children: parseInlineMathTokens(inner, depth + 1) });
        i = end + 2;
        continue;
      } else {
        // Strip orphan **
        i += 2;
        continue;
      }
    }

    // 3. \frac{num}{den}
    if (input.startsWith("\\frac", i)) {
      let j = i + 5;
      while (j < input.length && input[j] === " ") j++;
      if (input[j] === "{") {
        const close1 = findMatchingBrace(input, j);
        if (close1 !== -1) {
          let k = close1 + 1;
          while (k < input.length && input[k] === " ") k++;
          if (input[k] === "{") {
            const close2 = findMatchingBrace(input, k);
            if (close2 !== -1) {
              flushText();
              const numStr = input.slice(j + 1, close1);
              const denStr = input.slice(k + 1, close2);
              tokens.push({
                kind: "frac",
                num: parseInlineMathTokens(numStr, depth + 1),
                den: parseInlineMathTokens(denStr, depth + 1),
              });
              i = close2 + 1;
              continue;
            }
          }
        }
      }
    }

    // 4. \sqrt{...} or \sqrt[n]{...}
    if (input.startsWith("\\sqrt", i)) {
      let j = i + 5;
      let rootIdx: string | null = null;
      if (input[j] === "[") {
        const closeBracket = input.indexOf("]", j + 1);
        if (closeBracket !== -1) {
          rootIdx = input.slice(j + 1, closeBracket);
          j = closeBracket + 1;
        }
      }
      while (j < input.length && input[j] === " ") j++;
      if (input[j] === "{") {
        const close = findMatchingBrace(input, j);
        if (close !== -1) {
          flushText();
          if (rootIdx) {
            tokens.push({ kind: "sup", children: parseInlineMathTokens(rootIdx, depth + 1) });
          }
          tokens.push({
            kind: "sqrt",
            children: parseInlineMathTokens(input.slice(j + 1, close), depth + 1),
          });
          i = close + 1;
          continue;
        }
      }
    }

    // 5. Superscript: ^{...} or ^token (only when preceded by a math base character)
    if (input[i] === "^") {
      const prevChar = i > 0 ? input[i - 1] : "";
      const hasMathBase = /[A-Za-z0-9)\]}ΘΩΟαβγδεθλμπσφω∑∏]/.test(prevChar);
      if (hasMathBase || input[i + 1] === "{") {
        if (input[i + 1] === "{") {
          const close = findMatchingBrace(input, i + 1);
          if (close !== -1) {
            flushText();
            const expContent = input.slice(i + 2, close);
            tokens.push({ kind: "sup", children: parseInlineMathTokens(expContent, depth + 1) });
            i = close + 1;
            continue;
          }
        } else {
          // Match simple exponent like ^2, ^n, ^-1, ^T, ^(n-1)
          const parenMatch = /^\(([^()]{1,20})\)/.exec(input.slice(i + 1));
          const simpleMatch = /^([+-]?[A-Za-z0-9αβγθλμπ]+|[*′])/.exec(input.slice(i + 1));
          if (parenMatch) {
            flushText();
            tokens.push({
              kind: "sup",
              children: parseInlineMathTokens(parenMatch[1], depth + 1),
            });
            i += 1 + parenMatch[0].length;
            continue;
          } else if (simpleMatch) {
            flushText();
            tokens.push({
              kind: "sup",
              children: parseInlineMathTokens(simpleMatch[1], depth + 1),
            });
            i += 1 + simpleMatch[0].length;
            continue;
          }
        }
      }
    }

    // 6. Subscript: _{...} or _token (avoid snake_case identifiers like edge_cases_tested!)
    if (input[i] === "_") {
      const prevChar = i > 0 ? input[i - 1] : "";
      const nextSlice = input.slice(i + 1);
      if (input[i + 1] === "{") {
        const close = findMatchingBrace(input, i + 1);
        if (close !== -1) {
          flushText();
          const subContent = input.slice(i + 2, close);
          tokens.push({ kind: "sub", children: parseInlineMathTokens(subContent, depth + 1) });
          i = close + 1;
          continue;
        }
      } else {
        // Only treat `_token` as subscript for math bases (single letter, `log`, `lim`, `∑`, `∏`, `)`, `]`, Greek)
        // and short math subscripts (digits, single letters, i+1, n-1, b) so snake_case code names stay untouched!
        const beforeWord = /([A-Za-z0-9ΘΩΟαβγδεθλμπσφω∑∏)\]]+)$/.exec(input.slice(0, i))?.[1] || "";
        const isMathBase =
          beforeWord.length === 1 ||
          /^(?:log|ln|lg|lim|min|max|sum|prod|det|dim|rank|∑|∏)$/i.test(beforeWord) ||
          /[)\]]$/.test(prevChar);
        const subMatch = /^([0-9]+|[ijkmnabxyzt0-9](?:[+-][0-9])?)(?![A-Za-z0-9_])/.exec(nextSlice);
        if (isMathBase && subMatch) {
          flushText();
          tokens.push({
            kind: "sub",
            children: parseInlineMathTokens(subMatch[1], depth + 1),
          });
          i += 1 + subMatch[0].length;
          continue;
        }
      }
    }

    // 7. Convert standalone `<=`, `>=`, `!=`, `->`, `=>` in prose/math cleanly when appropriate
    if (input.startsWith("<=", i) && !input.startsWith("<==", i)) {
      textBuf += "≤";
      i += 2;
      continue;
    }
    if (input.startsWith(">=", i) && !input.startsWith(">==", i)) {
      textBuf += "≥";
      i += 2;
      continue;
    }
    if (input.startsWith("->", i) && input[i - 1] === " " && input[i + 2] === " ") {
      textBuf += "→";
      i += 2;
      continue;
    }
    if (input.startsWith("=>", i) && input[i - 1] === " " && input[i + 2] === " ") {
      textBuf += "⇒";
      i += 2;
      continue;
    }

    // Strip any stray LaTeX braces outside code blocks
    if (input[i] === "{" || input[i] === "}") {
      // Keep braces if looks like set notation `{1, 2, 3}` or `{x | ...}` or `{ }`
      const lookahead = input.slice(i, i + 25);
      if (input[i] === "{" && /^\{[^}]*(?:,|\||∈|:)/.test(lookahead)) {
        textBuf += input[i];
        i++;
        continue;
      }
      if (input[i] === "}" && /(?:,|\||∈|:)[^{]*$/.test(textBuf.slice(-30))) {
        textBuf += input[i];
        i++;
        continue;
      }
    }

    textBuf += input[i];
    i++;
  }

  flushText();
  return tokens;
}

/**
 * Splits a multi-paragraph AI explanation into structured blocks (code blocks, headings,
 * bullet lists, numbered lists, and math-formatted paragraphs).
 */
export function parseRichMathBlocks(raw: string): RichBlock[] {
  if (!raw || !raw.trim()) return [];

  // Preserve fenced code blocks untouched while normalizing math outside them
  const parts = raw.replace(/\r\n/g, "\n").split(/(```[\s\S]*?```)/g);
  const blocks: RichBlock[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("```") && part.endsWith("```")) {
      const inner = part.slice(3, -3);
      const firstNl = inner.indexOf("\n");
      const lang = firstNl !== -1 ? inner.slice(0, firstNl).trim() : "";
      const content = firstNl !== -1 ? inner.slice(firstNl + 1) : inner;
      blocks.push({ kind: "code", lang, content: content.trimEnd() });
      continue;
    }

    const cleaned = normalizeMathText(part);
    if (!cleaned) continue;

    const lines = cleaned.split("\n");
    let ulBuf: InlineMathToken[][] = [];
    let olBuf: InlineMathToken[][] = [];
    let paraBuf: string[] = [];

    const parseTableRowCells = (rowLine: string): string[] => {
      const trimmed = rowLine.trim().replace(/^\|/, "").replace(/\|$/, "");
      return trimmed.split("|").map((c) => c.trim());
    };
    const isTableSepLine = (rowLine: string): boolean => {
      const trimmed = rowLine.trim();
      return /^\|?[\s:?-]+\|[\s|:-]*$/.test(trimmed) && trimmed.includes("-");
    };

    const flushPara = () => {
      if (paraBuf.length > 0) {
        const joined = paraBuf.join(" ").trim();
        if (joined) {
          blocks.push({ kind: "paragraph", tokens: parseInlineMathTokens(joined) });
        }
        paraBuf = [];
      }
    };
    const flushUl = () => {
      if (ulBuf.length > 0) {
        blocks.push({ kind: "ul", items: ulBuf });
        ulBuf = [];
      }
    };
    const flushOl = () => {
      if (olBuf.length > 0) {
        blocks.push({ kind: "ol", items: olBuf });
        olBuf = [];
      }
    };

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim();
      if (!line) {
        flushPara();
        flushUl();
        flushOl();
        continue;
      }

      // Detect Markdown table: header row containing | followed by |---|---| separator row
      if (line.includes("|") && li + 1 < lines.length && isTableSepLine(lines[li + 1])) {
        flushPara();
        flushUl();
        flushOl();
        const headerCells = parseTableRowCells(line).map((c) => parseInlineMathTokens(c));
        const bodyRows: InlineMathToken[][][] = [];
        li += 2; // Skip separator row
        while (li < lines.length) {
          const rLine = lines[li].trim();
          if (!rLine || !rLine.includes("|")) {
            li -= 1;
            break;
          }
          const cells = parseTableRowCells(rLine).map((c) => parseInlineMathTokens(c));
          bodyRows.push(cells);
          li += 1;
        }
        if (headerCells.length > 0) {
          blocks.push({ kind: "table", headers: headerCells, rows: bodyRows });
        }
        continue;
      }

      const headingMatch = /^(#{1,4})\s+(.+)$/.exec(line);
      if (headingMatch) {
        flushPara();
        flushUl();
        flushOl();
        blocks.push({
          kind: "heading",
          level: headingMatch[1].length,
          tokens: parseInlineMathTokens(headingMatch[2]),
        });
        continue;
      }

      const ulMatch = /^[-•*]\s+(.+)$/.exec(line);
      if (ulMatch) {
        flushPara();
        flushOl();
        ulBuf.push(parseInlineMathTokens(ulMatch[1]));
        continue;
      }

      const olMatch = /^\d+[.)]\s+(.+)$/.exec(line);
      if (olMatch) {
        flushPara();
        flushUl();
        olBuf.push(parseInlineMathTokens(olMatch[1]));
        continue;
      }

      flushUl();
      flushOl();
      paraBuf.push(line);
    }

    flushPara();
    flushUl();
    flushOl();
  }

  return blocks;
}

/**
 * Converts a math-rich string into clean plain Unicode text (useful for copy-to-clipboard,
 * alt text, or previews where HTML tags aren't available).
 */
const SUPERSCRIPT_DIGITS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  n: "ⁿ",
  i: "ⁱ",
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
  "+": "₊",
  "-": "₋",
  i: "ᵢ",
  j: "ⱼ",
  k: "ₖ",
  n: "ₙ",
  x: "ₓ",
};

function tokensToUnicode(tokens: InlineMathToken[]): string {
  return tokens
    .map((t) => {
      switch (t.kind) {
        case "text":
          return t.value;
        case "code":
          return t.value;
        case "strong":
          return tokensToUnicode(t.children);
        case "sup": {
          const inner = tokensToUnicode(t.children);
          if ([...inner].every((c) => c in SUPERSCRIPT_DIGITS)) {
            return [...inner].map((c) => SUPERSCRIPT_DIGITS[c]).join("");
          }
          return `^(${inner})`;
        }
        case "sub": {
          const inner = tokensToUnicode(t.children);
          if ([...inner].every((c) => c in SUBSCRIPT_DIGITS)) {
            return [...inner].map((c) => SUBSCRIPT_DIGITS[c]).join("");
          }
          return `_${inner}`;
        }
        case "frac":
          return `(${tokensToUnicode(t.num)})/(${tokensToUnicode(t.den)})`;
        case "sqrt":
          return `√(${tokensToUnicode(t.children)})`;
      }
    })
    .join("");
}

export function formatMathPlainUnicode(raw: string): string {
  const norm = normalizeMathText(raw);
  return tokensToUnicode(parseInlineMathTokens(norm));
}
