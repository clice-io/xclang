/// The part of patches/0021 that follows from SemaCodeCompletion, in an
/// llvm-project tree with the patch applied: for each of its entry points
/// (the CodeComplete* and Produce*SignatureHelp member functions the parser
/// calls), a virtual member function of CodeCompletionHook of the same
/// name, taking the Sema, the entry point's parameters and, where the entry
/// point returns the type expected of an argument, where to store it; and
/// the first statement of the entry point's definition, which calls it.
/// Checks that they are there and match, or writes them (--write): at an
/// LLVM upgrade, apply what of the patch applies, write, format the changed
/// lines (git clang-format) and check again (README.md).
///
///   node patches/0021-completion-hook/hook.ts <llvm-project> [--write]

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ options: { write: { type: "boolean" } }, allowPositionals: true });
if (positionals.length !== 1) fail("<llvm-project> [--write]");
const header = path.join(positionals[0], "clang", "include", "clang", "Sema", "SemaCodeCompletion.h");
const source = path.join(positionals[0], "clang", "lib", "Sema", "SemaCodeComplete.cpp");

/// The comment in CodeCompletionHook after which its entry points' member
/// functions follow, to the end of the class.
const MARKER = "// The entry points of SemaCodeCompletion, in the order it declares them.";
/// The overload of CodeCompleteExpression that takes
/// CodeCompleteExpressionData, a type of SemaCodeComplete.cpp's own: Sema
/// calls it, the parser does not.
const INTERNAL = /\bCodeCompleteExpressionData\b/;

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

type Param = { type: string; name?: string };
type Function = { name: string; returns: string; params: Param[]; open: number; close: number; body: number };

/// The text with its comments and string and character literals blanked
/// out, offsets unchanged, for brackets to be counted.
function mask(text: string): string {
  let out = "";
  for (let i = 0; i < text.length;) {
    const end = text.startsWith("//", i) ? text.indexOf("\n", i)
      : text.startsWith("/*", i) ? text.indexOf("*/", i) + 2
      : text[i] === '"' || (text[i] === "'" && !/\w/.test(text[i - 1] ?? "")) ? literalEnd(text, i)
      : -2;
    if (end === -2) {
      out += text[i++];
      continue;
    }
    const stop = end < 0 ? text.length : end;
    out += text.slice(i, stop).replace(/[^\n]/g, " ");
    i = stop;
  }
  return out;
}

function literalEnd(text: string, start: number): number {
  for (let i = start + 1; i < text.length; ++i) {
    if (text[i] === "\\") ++i;
    else if (text[i] === text[start]) return i + 1;
  }
  return text.length;
}

/// The offset of the bracket that closes the one at `open`.
function closing(masked: string, open: number): number {
  const pairs: Record<string, string> = { "(": ")", "{": "}", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < masked.length; ++i) {
    if (pairs[masked[i]]) stack.push(pairs[masked[i]]);
    else if (masked[i] === stack[stack.length - 1] && (stack.pop(), stack.length === 0)) return i;
  }
  fail(`no bracket closes the one at offset ${open}`);
}

/// A parameter list, split at its top-level commas, without default
/// arguments.
function params(text: string): Param[] {
  const list: string[] = [];
  let depth = 0;
  let current = "";
  for (const c of text) {
    if ("<([{".includes(c)) ++depth;
    if (">)]}".includes(c)) --depth;
    if (c === "," && depth === 0) {
      list.push(current);
      current = "";
    } else current += c;
  }
  if (current.trim()) list.push(current);
  return list.map((p) => {
    const decl = p.replace(/=.*$/s, "").replace(/\s+/g, " ").trim();
    const named = /^(.*[\s*&])(\w+)$/.exec(decl);
    return named && !/^(const|volatile)$/.test(named[1].trim())
      ? { type: named[1].trim(), name: named[2] }
      : { type: decl };
  });
}

/// The functions named `pattern` declared (or defined) in `text` from
/// `from` to `to`.
function functions(text: string, masked: string, pattern: RegExp, from = 0, to = text.length): Function[] {
  const found: Function[] = [];
  for (const m of masked.slice(from, to).matchAll(pattern)) {
    const open = from + m.index + m[0].length - 1;
    const close = closing(masked, open);
    const after = /^\s*(const\s*)?([;{])/.exec(masked.slice(close + 1));
    if (!after) fail(`${m[2]} is followed by neither a body nor ';'`);
    found.push({
      name: m[2], returns: m[1], params: params(masked.slice(open + 1, close)), open, close,
      body: after[2] === "{" ? close + 1 + after[0].length : -1,
    });
  }
  return found;
}

const normalize = (text: string) => text.replace(/\s+/g, " ").replace(/ ?([^\w ]) ?/g, "$1").trim();

const headerText = fs.readFileSync(header, "utf8");
const headerMasked = mask(headerText);
const sourceText = fs.readFileSync(source, "utf8");
const sourceMasked = mask(sourceText);

/// The entry points, as SemaCodeCompletion declares them.
const semaStart = /class SemaCodeCompletion : public SemaBase \{/.exec(headerMasked);
if (!semaStart) fail(`no class SemaCodeCompletion in ${header}`);
const semaOpen = semaStart.index + semaStart[0].length - 1;
const entries = functions(headerText, headerMasked, /\b(void|QualType)\s+((?:CodeComplete|Produce)\w*)\s*\(/g,
  semaOpen, closing(headerMasked, semaOpen))
  .filter((e) => !e.params.some((p) => INTERNAL.test(p.type)));
if (entries.some((e) => e.body >= 0)) fail("an entry point is defined in SemaCodeCompletion.h");

/// Their definitions in SemaCodeComplete.cpp, by name and arity.
const definitions = functions(sourceText, sourceMasked, /\b(void|QualType)\s+SemaCodeCompletion::((?:CodeComplete|Produce)\w*)\s*\(/g)
  .filter((d) => !d.params.some((p) => INTERNAL.test(p.type)));
const problems: string[] = [];
const pairs = entries.map((entry) => {
  const def = definitions.find((d) => d.name === entry.name && d.params.length === entry.params.length);
  if (!def) fail(`SemaCodeComplete.cpp defines no ${entry.name} of ${entry.params.length} parameters`);
  return { entry, def };
});

/// The hook's member function and the call to it, of each.
const generated = pairs.map(({ entry, def }) => {
  const names = entry.params.map((p, i) => p.name ?? def.params[i].name);
  const unnamed = names.findIndex((n) => !n);
  if (unnamed >= 0) fail(`${entry.name}'s parameter ${unnamed + 1} is unnamed in both its declaration and its definition`);
  const expected = entry.returns === "QualType";
  /// A parameter's type, without the const of one passed by value.
  const type = (t: string) => /[*&]/.test(t) ? t : t.replace(/^const /, "");
  const declaration = `  virtual bool ${entry.name}(${["Sema &SemaRef", ...entry.params.map((p, i) => `${type(p.type)} ${names[i]}`),
    ...expected ? ["QualType &Expected"] : []].join(", ")}) { return false; }`;
  const args = ["SemaRef", ...def.params.map((p, i) => p.name ?? names[i]), ...expected ? ["Expected"] : []].join(", ");
  const call = expected
    ? `if (CodeCompletionHook *H = getHook()) { QualType Expected; if (H->${entry.name}(${args})) return Expected; }`
    : `if (CodeCompletionHook *H = getHook(); H && H->${entry.name}(${args})) return;`;
  return { entry, def, names, declaration, call };
});

/// CodeCompletionHook's member functions from MARKER on.
const hookStart = /class CodeCompletionHook \{/.exec(headerMasked);
if (!hookStart) fail(`no class CodeCompletionHook in ${header}`);
const hookClose = closing(headerMasked, hookStart.index + hookStart[0].length - 1);
const marker = headerText.indexOf(MARKER, hookStart.index);
if (marker < 0 || marker > hookClose) fail(`CodeCompletionHook has no "${MARKER}"`);
const block = headerText.slice(marker + MARKER.length, hookClose);
const blockText = `\n${generated.map((g) => g.declaration).join("\n")}\n`;

/// The statement a definition starts with, if it calls the hook.
function firstStatement(def: Function): { start: number; end: number } | undefined {
  const start = def.body + /^\s*/.exec(sourceMasked.slice(def.body))![0].length;
  if (!sourceMasked.startsWith("if (CodeCompletionHook *H =", start)) return undefined;
  const after = closing(sourceMasked, start + 3) + 1;
  const next = after + /^\s*/.exec(sourceMasked.slice(after))![0].length;
  return { start, end: sourceMasked[next] === "{" ? closing(sourceMasked, next) + 1 : sourceMasked.indexOf(";", next) + 1 };
}

/// What differs from what is generated: the hook's member functions, and
/// each definition's first statement and unnamed parameters.
const blockDiffers = normalize(block) !== normalize(blockText);
const calls = generated.map((g) => {
  const first = firstStatement(g.def);
  return { ...g, first, differs: !first || normalize(sourceText.slice(first.start, first.end)) !== normalize(g.call),
    unnamed: g.def.params.some((p) => !p.name) };
});

if (values.write) {
  /// From the end of the file back, so that offsets before stay valid: in
  /// each definition the first statement, then the parameter list.
  let text = sourceText;
  for (const c of calls.sort((a, b) => b.def.open - a.def.open)) {
    if (c.differs) {
      text = c.first ? text.slice(0, c.first.start) + c.call + text.slice(c.first.end)
        : `${text.slice(0, c.def.body)}\n  ${c.call}${text.slice(c.def.body)}`;
    }
    if (c.unnamed) {
      const list = c.def.params.map((p, i) => `${p.type}${/[*&]$/.test(p.type) ? "" : " "}${p.name ?? c.names[i]}`);
      text = text.slice(0, c.def.open + 1) + list.join(", ") + text.slice(c.def.close);
    }
  }
  fs.writeFileSync(source, text);
  if (blockDiffers) fs.writeFileSync(header, headerText.slice(0, marker + MARKER.length) + blockText + headerText.slice(hookClose));
  const changed = calls.filter((c) => c.differs || c.unnamed).length + (blockDiffers ? 1 : 0);
  console.log(`${generated.length} entry points; ${changed ? "wrote what differed: format the changed lines (git clang-format)" : "nothing differed"}`);
} else {
  for (const c of calls) {
    if (!normalize(block).includes(normalize(c.declaration))) problems.push(`CodeCompletionHook has no ${c.declaration.trim()}`);
    if (c.unnamed) problems.push(`${c.entry.name} has unnamed parameters in SemaCodeComplete.cpp`);
    if (c.differs) problems.push(`${c.entry.name} in SemaCodeComplete.cpp does not start with ${c.call}`);
  }
  for (const m of block.matchAll(/virtual bool (\w+)\(/g)) {
    if (!entries.some((e) => e.name === m[1])) problems.push(`CodeCompletionHook::${m[1]} is no entry point of SemaCodeCompletion`);
  }
  if (blockDiffers && !problems.length) problems.push("CodeCompletionHook's entry points are not in SemaCodeCompletion's order");
  if (problems.length) fail(`${problems.join("\n")}\n(--write writes them)`);
  console.log(`${generated.length} entry points, each with its member function of CodeCompletionHook and calling it first`);
}
