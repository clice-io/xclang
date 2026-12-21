/// Check a release toolchain on the machine it is built for:
///
/// - its own programs do not load a C++ runtime, and on Linux need no
///   glibc newer than 2.17; they allocate with mimalloc; a musl host's are
///   static, with 8 MiB thread stacks;
/// - a C and a C++ program (exceptions, iostreams, threads) build for every
///   target it carries (macOS ones only on macOS: the SDK) and run where
///   this machine can run them; with --out, those it cannot run go to
///   <dir>/<target>/smoke-<host>, for tests/lib/on-target.ts to run on a
///   machine of the target;
/// - the musl targets' programs are static: no program interpreter, no
///   shared library; std::filesystem, std::format, an exception through
///   musl's qsort and `import std;` too;
/// - the MinGW targets' UBSan, and x64's ASan with libc++'s ASan build and
///   its DLL, from 23.1.3.4;
/// - the MSVC targets' catchable types name the copy constructor of a type
///   thrown in a C++20 module, and its BMI is the same bytes when built again;
/// - natively also `import std;`, a precompiled header and ThinLTO;
/// - dSYM and GSYM debug symbols by the tree's dsymutil and llvm-gsymutil;
/// - share/licenses names every component.
///
///   node tests/toolchain/smoke.ts --tree <xclang> [--out <dir>]

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import * as common from "../../toolchain/common.ts";
import * as licenses from "../../toolchain/licenses.ts";
import { programsDir, writePrograms, type Program } from "../lib/on-target.ts";
import { since } from "../lib/version.ts";

const { values } = parseArgs({ options: { tree: { type: "string" }, out: { type: "string" } } });
if (!values.tree) fail("--tree <xclang> [--out <dir>]");
const tree = path.resolve(values.tree);
const windows = process.platform === "win32";
const exe = windows ? ".exe" : "";
const arch = os.arch() === "arm64" ? "aarch64" : "x86_64";
/// On a musl machine (Alpine), the musl host's tree.
const muslHost = common.muslMachine();
/// Whose programs allocate with mimalloc (toolchain/toolchain.ts).
const mimalloc = muslHost || since("23.1.6.1");
const native = windows ? `${arch}-w64-mingw32`
  : process.platform === "darwin" ? `${arch}-apple-darwin` : `${arch}-unknown-linux-${muslHost ? "musl" : "gnu"}`;
const work = fs.mkdtempSync(path.join(os.tmpdir(), "xclang-smoke-"));
const failures: string[] = [];

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function tool(name: string): string {
  return path.join(tree, "bin", name + exe);
}

function run(cmd: string, args: string[]): string | undefined {
  console.log(`+ ${[cmd, ...args].join(" ")}`);
  const result = spawnSync(cmd, args, { encoding: "utf8", cwd: work });
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.status !== 0) {
    failures.push(`${path.basename(cmd)} ${args.join(" ")}`);
    return undefined;
  }
  return result.stdout;
}

function write(name: string, text: string): string {
  const file = path.join(work, name);
  fs.writeFileSync(file, text);
  return file;
}

const helloC = write("hello.c", `#include <stdio.h>
int main(void) { puts("hello c"); return 0; }
`);
const helloCxx = write("hello.cpp", `#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>
int main() {
  std::vector<std::string> words{"hello", "c++"};
  std::string joined;
  std::thread worker([&] { for (const auto& w : words) joined += w + " "; });
  worker.join();
  try { throw std::runtime_error(joined); }
  catch (const std::exception& e) { std::cout << e.what() << std::endl; }
}
`);

/// 1. The toolchain's own programs.
run(tool("clang"), ["--version"]);
/// llvm is clang, lld and most tools; elsewhere they are its names (on
/// Windows, programs that start it). FileCheck stands alone.
const programs = [tool("llvm"), tool("clang"), tool("ld.lld"), tool("llvm-ar"), tool("FileCheck")];
/// xclang's own command, in the archives that carry it (xclang/build.ts),
/// built for the release of the archive.
if (fs.existsSync(tool("xclang"))) {
  programs.push(tool("xclang"));
  const said = /^xclang (\S+)$/m.exec(run(tool("xclang"), ["--version"]) ?? "")?.[1];
  const config = path.join(tree, "lib", "cmake", "xclang", "xclang-config-version.cmake");
  const release = /^set\(PACKAGE_VERSION "(.+)"\)$/m.exec(fs.readFileSync(config, "utf8"))?.[1];
  if (!release || said !== release) failures.push(`xclang --version says ${said}, the archive is of ${release}`);
}
for (const file of programs) {
  const program = path.basename(file);
  if (!fs.existsSync(file)) {
    failures.push(`missing ${file}`);
    continue;
  }
  if (process.platform === "darwin") {
    const libs = run(tool("llvm-otool"), ["-L", file]) ?? "";
    if (/libc\+\+/.test(libs)) failures.push(`${program} loads libc++: ${libs}`);
  } else {
    const libs = run(tool("llvm-readobj"), ["--needed-libs", file]) ?? "";
    if (/libc\+\+|libstdc\+\+|libgcc|libunwind|winpthread/i.test(libs)) failures.push(`${program} loads a C++ runtime`);
    if (muslHost) {
      /// Static, with 8 MiB thread stacks (toolchain/toolchain.ts).
      const headers = run(tool("llvm-readelf"), ["--program-headers", "--dynamic-table", file]) ?? "";
      if (/\bINTERP\b|\(NEEDED\)/.test(headers)) failures.push(`${program} is not static`);
      const stack = /GNU_STACK\s+\S+\s+\S+\s+\S+\s+\S+\s+(0x[0-9a-f]+)/.exec(headers)?.[1];
      if (program !== "xclang" && Number(stack) !== 8 << 20) failures.push(`${program}'s threads have ${stack ?? "musl's 128 KiB"} of stack`);
    } else if (process.platform === "linux") {
      const versions = run(tool("llvm-readelf"), ["--version-info", file]) ?? "";
      const glibc = [...versions.matchAll(/GLIBC_2\.(\d+)/g)].map((m) => Number(m[1]));
      const newest = Math.max(0, ...glibc);
      console.log(`${program} needs glibc 2.${newest}`);
      if (newest > 17) failures.push(`${program} needs glibc 2.${newest}`);
    }
  }
}

/// The musl targets, in the archives that carry them: every one of 23.1.2.10
/// and later, where a missing target fails. For archives before, a machine of
/// the target has nothing to run, which an empty list says
/// (tests/lib/on-target.ts).
const MUSL = ["x86_64-unknown-linux-musl", "aarch64-unknown-linux-musl"];
const musl = MUSL.filter((t) => fs.existsSync(path.join(tree, t)));
if (since("23.1.2.10")) for (const t of MUSL) if (!musl.includes(t)) failures.push(`the archive has no ${t}`);
if (values.out && !musl.length) for (const t of MUSL) writePrograms(programsDir(path.resolve(values.out), t, "smoke"), []);

/// The headers that targets share are in the archive once
/// (common.shareHeaders), each target's __config_site its own.
const triples: [string, string][] = [
  ["x86_64-unknown-linux-gnu", "x86_64-unknown-linux-gnu"], ["aarch64-unknown-linux-gnu", "aarch64-unknown-linux-gnu"],
  ["x86_64-w64-mingw32", "x86_64-w64-windows-gnu"], ["aarch64-w64-mingw32", "aarch64-w64-windows-gnu"],
  ["aarch64-apple-darwin", "aarch64-apple-darwin"], ["x86_64-apple-darwin", "x86_64-apple-darwin"],
  ...musl.map((t): [string, string] => [t, t]),
];
for (const file of ["libc++/include/c++/v1/vector", "mingw-w64/include/windows.h",
  ...triples.map(([, clang]) => `libc++/include/${clang}/c++/v1/__config_site`)]) {
  if (!fs.existsSync(path.join(tree, file))) failures.push(`no ${file}`);
}
for (const dir of ["include", ...triples.flatMap(([t]) => [`${t}/include`, `${t}/usr/include/c++`])]) {
  if (fs.existsSync(path.join(tree, dir))) failures.push(`${dir}: a copy of the shared headers`);
}

/// The license notices of what the archive holds (toolchain/licenses.ts).
failures.push(...licenses.check(tree, ["xclang", "llvm-project", "zstd", "glibc", "linux", "nss", "mingw-w64",
  ...(musl.length ? ["musl"] : []), ...(mimalloc ? ["mimalloc"] : []), ...(fs.existsSync(tool("xclang")) ? ["rust", "rust-crates"] : [])]));
/// With the notices that LLVM keeps only in its sources' comments.
if (since("23.1.3.1")) {
  for (const { file } of licenses.LLVM_NOTICES) {
    const notice = path.join(tree, "share", "licenses", "llvm-project", `${file}.license`);
    if (!fs.existsSync(notice)) failures.push(`no ${notice}`);
  }
}

/// A host's programs allocate with mimalloc, which says so with
/// MIMALLOC_VERBOSE (toolchain/toolchain.ts): the musl hosts', and since
/// 23.1.6.1 every host's.
if (mimalloc) {
  const result = spawnSync(tool("clang"), ["--version"], { encoding: "utf8", env: { ...process.env, MIMALLOC_VERBOSE: "1" } });
  if (!/^mimalloc: /m.test(result.stderr ?? "")) failures.push(`clang does not allocate with mimalloc: ${result.stderr}`);
}

run(tool("FileCheck"), [write("check.txt", "CHECK: hello\nCHECK-NEXT: world\n"),
  `--input-file=${write("input.txt", "hello\nworld\n")}`]);

/// clang's crash stack trace by the tree's llvm-symbolizer, from 23.1.2.10.
/// On Windows every frame is in a module, down to the thread's start (on
/// arm64 the last one was a system DLL's signed return address before
/// patches/0010). On macOS no frame of llvm is named: llvm has no symbols,
/// where the weak definitions it exported named each frame after the
/// nearest one before it (toolchain/toolchain.ts); the last frame, dyld's,
/// is in none of the images LLVM lists.
if ((windows || process.platform === "darwin") && since("23.1.2.10")) {
  const args = ["-fno-crash-diagnostics", "-c", write("crash.c", "#pragma clang __debug crash\n"), "-o", path.join(work, "crash.o")];
  console.log(`+ ${tool("clang")} ${args.join(" ")}`);
  const result = spawnSync(tool("clang"), args, { encoding: "utf8", cwd: work });
  process.stderr.write(result.stderr ?? "");
  const frames = (result.stderr ?? "").split(/\r?\n/).filter((line) => /^\s*#\d+ 0x[0-9a-f]+/i.test(line));
  if (windows) {
    const bare = frames.filter((line) => /^\s*#\d+ 0x[0-9a-f]+\s*$/i.test(line));
    if (result.status === 0 || frames.length < 10 || bare.length) {
      failures.push(`clang's crash stack trace: ${frames.length} frames, ${bare.length} in no module`);
    }
  } else {
    const llvm = frames.filter((line) => /\/bin\/llvm\+0x/.test(line));
    const named = llvm.filter((line) => !/^\s*#\d+ 0x[0-9a-f]+ \(/i.test(line));
    if (result.status === 0 || llvm.length < 10 || named.length) {
      failures.push(`clang's crash stack trace: ${llvm.length} frames of llvm, ${named.length} named`);
    }
    const symbols = run(tool("llvm-nm"), ["--defined-only", tool("llvm")]);
    if (symbols === undefined || symbols.trim()) failures.push(`llvm has symbols: ${(symbols ?? "").split("\n").slice(0, 5).join(", ")}`);
  }
}

/// 2. Every target this machine can build for.
const targets = [
  "x86_64-unknown-linux-gnu", "aarch64-unknown-linux-gnu", "x86_64-w64-mingw32", "aarch64-w64-mingw32",
  ...(process.platform === "darwin" ? ["aarch64-apple-darwin", "x86_64-apple-darwin"] : []),
  ...musl,
];
/// What runs here: the native target, x86_64 macOS on arm64 macOS
/// (Rosetta), x86_64 Windows on arm64 Windows (emulation), and musl's static
/// programs on Linux of their architecture.
const runnable = (t: string) => t === native ||
  (native === "aarch64-apple-darwin" && t === "x86_64-apple-darwin") ||
  (native === "aarch64-w64-mingw32" && t === "x86_64-w64-mingw32") ||
  (process.platform === "linux" && t === `${arch}-unknown-linux-musl`);
/// What does not run here, kept for a machine of its target (--out).
const elsewhere = new Map<string, Program[]>();
function keep(t: string, file: string, expect: string): void {
  if (!values.out || runnable(t)) return;
  const dir = programsDir(path.resolve(values.out), t, "smoke");
  fs.copyFileSync(file, path.join(dir, path.basename(file)));
  elsewhere.set(dir, [...elsewhere.get(dir) ?? [], { file: path.basename(file), expect }]);
}
for (const t of targets) {
  const suffix = t.endsWith("mingw32") ? ".exe" : "";
  for (const [source, driver, expected] of [[helloC, "clang", "hello c"], [helloCxx, "clang++", "hello c++"]]) {
    const out = path.join(work, `${path.basename(source)}-${t}${suffix}`);
    if (run(tool(driver), [`--target=${t}`, "-O2", source, "-o", out]) === undefined) continue;
    run(tool("llvm-readobj"), ["--file-headers", out]);
    keep(t, out, expected);
    if (runnable(t)) {
      const output = run(out, []);
      if (output !== undefined && !output.includes(expected)) failures.push(`${out} printed ${JSON.stringify(output)}`);
    }
  }
}

/// The MinGW targets' sanitizers, from 23.1.3.4: UBSan for both, and for
/// x64 ASan with libc++'s ASan build, whose std::string reports a
/// container-overflow. ASan's runtime is a DLL: the x64 host's program
/// finds the one in bin/ through PATH, as conda's activation has it; on a
/// machine of the target, the one copied beside it from compiler-rt's
/// directory. An x64 ASan program runs on x64 Windows only: under arm64
/// Windows' emulation, ASan cannot intercept ucrtbase's functions.
if (since("23.1.3.4")) {
  const ubsan = write("sanitize-ubsan.cpp", `#include <climits>
#include <cstdio>
int main(int argc, char**) { int n = INT_MAX; n += argc; std::printf("%d\\n", n); }
`);
  for (const t of ["x86_64-w64-mingw32", "aarch64-w64-mingw32"]) {
    const out = path.join(work, `sanitize-ubsan-${t}.exe`);
    if (run(tool("clang++"), [`--target=${t}`, "-fsanitize=undefined", "-O1", ubsan, "-o", out]) === undefined) continue;
    keep(t, out, "runtime error: signed integer overflow");
    if (runnable(t)) expectReport(`-fsanitize=undefined for ${t}`, out, [], "runtime error: signed integer overflow");
  }
  const t = "x86_64-w64-mingw32";
  const asan = path.join(tree, t, "lib", "asan");
  const overflow = write("sanitize-string-mingw.cpp", `#include <string>
int main(int argc, char**) {
  std::string s(40, 'x');
  s.reserve(100);
  return s.data()[40 + argc];
}
`);
  const out = path.join(work, "sanitize-string-mingw.exe");
  const flags = ["-fsanitize=address", "-isystem", path.join(asan, "include"), "-nostdlib++", path.join(asan, "libc++.a")];
  if (run(tool("clang++"), [`--target=${t}`, ...flags, "-g", "-O1", overflow, "-o", out]) !== undefined) {
    const dll = "libclang_rt.asan_dynamic.dll";
    if (native === t) {
      const env = { ...process.env, PATH: `${path.join(tree, "bin")}${path.delimiter}${process.env.PATH}` };
      const result = spawnSync(out, [], { encoding: "utf8", cwd: work, env, timeout: 600_000 });
      if (result.status === 0 || !/AddressSanitizer: container-overflow/.test(result.stderr ?? "")) {
        failures.push(`std::string under ASan for ${t}, the DLL from bin/: exit ${result.status}, ${(result.stderr ?? "").slice(0, 2000)}`);
      }
    } else if (values.out) {
      const dir = programsDir(path.resolve(values.out), t, "smoke");
      fs.copyFileSync(out, path.join(dir, path.basename(out)));
      fs.copyFileSync(path.join(tree, "lib", "clang", fs.readdirSync(path.join(tree, "lib", "clang"))[0]!, "lib", "x86_64-w64-windows-gnu", dll),
        path.join(dir, dll));
      elsewhere.set(dir, [...elsewhere.get(dir) ?? [], { file: path.basename(out), expect: "AddressSanitizer: container-overflow", fails: true }]);
    }
  }
}

/// The "pc" spellings of the Linux and MinGW targets, which have config
/// files of their own, find compiler-rt too (patches/0013, from 23.1.2.10).
if (since("23.1.2.10")) {
  for (const t of ["x86_64-unknown-linux-gnu", "aarch64-unknown-linux-gnu", "x86_64-w64-mingw32", "aarch64-w64-mingw32"]) {
    const spelled = t.replace(/-(unknown|w64)-/, "-pc-").replace("mingw32", "windows-gnu");
    const out = path.join(work, `hello-${spelled}${t.endsWith("mingw32") ? ".exe" : ""}`);
    if (run(tool("clang"), [`--target=${spelled}`, "-O2", helloC, "-o", out]) === undefined || !runnable(t)) continue;
    const output = run(out, []);
    if (output !== undefined && !output.includes("hello c")) failures.push(`${out} printed ${JSON.stringify(output)}`);
  }
}

/// The arm64 spellings of the aarch64 targets, Apple's and Microsoft's name
/// of the architecture, read the target's config file, which none had
/// before 23.1.3.1 (the compile was the host's), and the Linux and MinGW
/// targets find compiler-rt for them (patches/0013): their programs link,
/// and run where this machine can run them. The MSVC target's, config files
/// only, name compiler-rt's builtins of aarch64 and their directory.
{
  const read = (driver: string, args: string[]) => /^Configuration file: .*[\\/]([^\\/\r\n]+?)\r?$/m
    .exec(spawnSync(tool(driver), ["-###", ...args], { encoding: "utf8", cwd: work }).stderr ?? "")?.[1];
  const spellings: [string, string, string][] = [
    ["arm64-linux-gnu", "arm64-unknown-linux-gnu", "aarch64-unknown-linux-gnu"],
    ["arm64-pc-linux-gnu", "arm64-pc-linux-gnu", "aarch64-unknown-linux-gnu"],
    ["arm64-w64-mingw32", "arm64-w64-windows-gnu", "aarch64-w64-mingw32"],
    ["arm64-pc-windows-gnu", "arm64-pc-windows-gnu", "aarch64-w64-mingw32"],
    ["arm64-pc-windows-msvc", "arm64-pc-windows-msvc", "aarch64-pc-windows-msvc"],
    ["arm64-windows-msvc", "arm64-unknown-windows-msvc", "aarch64-pc-windows-msvc"],
    ...musl.filter((t) => t.startsWith("aarch64-")).map((t): [string, string, string] => ["arm64-linux-musl", "arm64-unknown-linux-musl", t]),
  ];
  for (const [spelled, cfg, t] of spellings) {
    const got = read("clang", [`--target=${spelled}`, "-c", helloC]);
    if (got !== `${cfg}.cfg`) failures.push(`clang --target=${spelled} reads ${got}, not ${cfg}.cfg`);
    if (t.endsWith("msvc") || !since("23.1.3.1")) continue;
    const out = path.join(work, `hello-${spelled}${t.endsWith("mingw32") ? ".exe" : ""}`);
    if (run(tool("clang"), [`--target=${spelled}`, "-O2", helloC, "-o", out]) === undefined || !runnable(t)) continue;
    const output = run(out, []);
    if (output !== undefined && !output.includes("hello c")) failures.push(`${out} printed ${JSON.stringify(output)}`);
  }
  const cl = read("clang-cl", ["--target=arm64-pc-windows-msvc", "/c", "--", helloC]);
  if (cl !== "arm64-pc-windows-msvc-clang-cl.cfg") failures.push(`clang-cl --target=arm64-pc-windows-msvc reads ${cl}`);
  /// -### writes a Windows path's backslashes doubled.
  const link = (spawnSync(tool("clang"), ["--target=arm64-pc-windows-msvc", "-###", helloC, "-o", path.join(work, "hello-arm64.exe")],
    { encoding: "utf8", cwd: work }).stderr ?? "").replace(/\\+/g, "/");
  if (!link.includes("--dependent-lib=clang_rt.builtins-aarch64.lib") ||
    !/lld-link.*"-libpath:[^"]*\/lib\/clang\/\d+\/lib\/windows"/.test(link)) {
    failures.push(`clang --target=arm64-pc-windows-msvc links without compiler-rt's builtins of aarch64: ${link}`);
  }
}

/// A COFF object's header has no compile time for MinGW targets, as GNU
/// tools write it, and has it for MSVC ones, as link.exe /INCREMENTAL wants
/// (LLVM 23.1.6, and patches/0014 from 23.1.2.10 before it).
if (since("23.1.2.10")) {
  const bare = write("stamp.c", "int stamp(void) { return 0; }\n");
  for (const [target, zero] of [["x86_64-w64-mingw32", true], ["x86_64-pc-windows-msvc", false]] as const) {
    const object = path.join(work, `stamp-${target}.o`);
    if (run(tool("clang"), [`--target=${target}`, "-c", bare, "-o", object]) === undefined) continue;
    const stamp = fs.readFileSync(object).readUInt32LE(4);
    if ((stamp === 0) !== zero) failures.push(`${target}: the COFF object's TimeDateStamp is ${stamp}`);
  }
}

/// lld-link lays out a program the same way on every link: 24 objects,
/// each with a local hot() that its f<i> calls, in a call graph profile as
/// PGO leaves it, linked 12 times give one program (patches/0017, from
/// 23.1.2.10).
if (since("23.1.2.10")) {
  const assemble = (name: string, text: string) => {
    const object = path.join(work, `${name}.obj`);
    const ok = run(tool("clang"), ["--target=x86_64-pc-windows-msvc", "--no-default-config", "-c", write(`${name}.s`, text), "-o", object]);
    return ok === undefined ? undefined : object;
  };
  const local = (name: string, body: string) =>
    `\t.def ${name}; .scl 3; .type 32; .endef\n\t.section .text,"xr",one_only,${name}\n${name}:\n${body}\tretq\n`;
  const objects = [assemble("cg-main", `\t.text\n\t.globl entry\nentry:\n${Array.from({ length: 24 }, (_, i) => `\tcallq f${i + 1}\n`).join("")}\tretq\n`)];
  for (let i = 1; i <= 24; i++) {
    objects.push(assemble(`cg${i}`, [
      local("hot", `\tleal ${i}(%rcx), %eax\n`),
      local("cold", `\tleal -${i}(%rcx), %eax\n`),
      `\t.def f${i}; .scl 2; .type 32; .endef\n\t.section .text,"xr",one_only,f${i}\n\t.globl f${i}\nf${i}:\n\tcallq hot\n\tcallq cold\n\tretq\n`,
      `\t.cg_profile f${i}, hot, ${1000 + i}\n\t.cg_profile f${i}, cold, 1\n`,
    ].join("")));
  }
  if (!objects.includes(undefined)) {
    const programs = new Set<string>();
    for (let link = 0; link < 12; link++) {
      const out = path.join(work, `cg-${link}.exe`);
      if (run(tool("lld-link"), ["/entry:entry", "/subsystem:console", "/nodefaultlib", "/Brepro", `/out:${out}`, ...objects as string[]]) === undefined) break;
      programs.add(createHash("sha256").update(fs.readFileSync(out)).digest("hex"));
    }
    if (programs.size > 1) failures.push(`lld-link: 12 links of the same objects gave ${programs.size} different programs`);
  }
}

/// Atomics too wide to be lock-free, from compiler-rt; -latomic as GCC's
/// toolchains want it.
const atomics = write("atomics.cpp", `#include <atomic>
#include <cstdio>
struct Big { long a, b, c; };
std::atomic<Big> big{Big{1, 2, 3}};
std::atomic<__int128> wide{41};
int main() {
  Big b = big.load();
  big.store({b.a, b.b, b.c + 1});
  wide.fetch_add(1);
  std::printf("atomics %ld %d\\n", big.load().c, static_cast<int>(wide.load()));
}
`);
for (const t of targets) {
  const out = path.join(work, `atomics-${t}${t.endsWith("mingw32") ? ".exe" : ""}`);
  const latomic = t.includes("apple") ? [] : ["-latomic"];
  if (run(tool("clang++"), [`--target=${t}`, "-O2", atomics, "-o", out, ...latomic]) === undefined) continue;
  keep(t, out, "atomics 4 42");
  if (!runnable(t)) continue;
  const output = run(out, []);
  if (output !== undefined && !output.includes("atomics 4 42")) failures.push(`${out} printed ${JSON.stringify(output)}`);
}

/// Hardening flags, GCC's runtime libraries named explicitly, and fully
/// static Linux programs.
for (const t of targets) {
  const out = path.join(work, `hardened-${t}${t.endsWith("mingw32") ? ".exe" : ""}`);
  const gcc = t.includes("apple") ? [] : ["-lgcc", "-lgcc_eh", "-lgcc_s"];
  if (run(tool("clang"), [`--target=${t}`, "-O2", "-D_FORTIFY_SOURCE=2", "-fstack-protector-strong", helloC, "-o", out, ...gcc]) !== undefined && runnable(t)) {
    run(out, []);
  }
  if (!t.includes("linux")) continue;
  const staticOut = path.join(work, `static-${t}`);
  if (run(tool("clang++"), [`--target=${t}`, "-static", "-O2", helloCxx, "-o", staticOut]) !== undefined) keep(t, staticOut, "hello c++");
  if (fs.existsSync(staticOut) && runnable(t)) {
    const output = run(staticOut, []);
    if (output !== undefined && !output.includes("hello c++")) failures.push(`${staticOut} printed ${JSON.stringify(output)}`);
  }
}

/// `import std;`: libc++'s std module, built for the target from the sources
/// its module manifest names, and a program importing it, run here or kept.
function importStd(t: string): void {
  const manifest = run(tool("clang++"), [`--target=${t}`, "-print-library-module-manifest-path"])?.trim();
  if (!manifest || !fs.existsSync(manifest)) {
    failures.push(`no module manifest for ${t}: ${manifest}`);
    return;
  }
  const std = JSON.parse(fs.readFileSync(manifest, "utf8")).modules.find((m: { "logical-name": string }) => m["logical-name"] === "std");
  const stdSource = path.resolve(path.dirname(manifest), std["source-path"]);
  const useStd = write("use_std.cpp", `import std;
int main() { std::println("{} {}", "import", std::vector{1, 2, 3}); }
`);
  const pcm = path.join(work, `std-${t}.pcm`);
  const flags = [`--target=${t}`, "-std=c++23", "-O2"];
  if (run(tool("clang++"), [...flags, "-Wno-reserved-module-identifier", "--precompile", stdSource, "-o", pcm]) === undefined) return;
  const program = path.join(work, `use_std-${t}${t === native ? exe : ""}`);
  if (run(tool("clang++"), [...flags, `-fmodule-file=std=${pcm}`, useStd, pcm, "-o", program]) === undefined) return;
  keep(t, program, "import [1, 2, 3]");
  if (!runnable(t)) return;
  const output = run(program, []);
  if (output !== undefined && !output.includes("import [1, 2, 3]")) failures.push(`${program} printed ${JSON.stringify(output)}`);
}

/// The musl targets: static programs, with no program interpreter and no
/// dynamic section, so no shared library either; what of libc++ leans on
/// musl (std::filesystem, std::format's locale, threads); an exception
/// through musl's qsort, whose objects have unwind tables
/// (toolchain/sysroot.ts); `import std;`; UBSan.
const muslCxx = write("musl.cpp", `#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <format>
#include <stdexcept>
#include <thread>
static int compare(const void*, const void*) { throw std::runtime_error("thrown through qsort"); }
int main() {
  int v[] = {2, 1};
  try { std::qsort(v, 2, sizeof(int), compare); } catch (const std::exception& e) { std::puts(e.what()); }
  auto dir = std::filesystem::temp_directory_path() / "xclang-musl";
  std::filesystem::create_directories(dir);
  std::jthread([&] { std::FILE* f = std::fopen((dir / "a.txt").c_str(), "w"); std::fputs("musl", f); std::fclose(f); });
  std::puts(std::format("{} {} {:.2f}", std::filesystem::file_size(dir / "a.txt"), dir.filename().string(), 3.14159).c_str());
  std::filesystem::remove_all(dir);
}
`);
for (const t of musl) {
  for (const [source, driver, std, expected] of [[helloC, "clang", "-std=c17", "hello c"], [muslCxx, "clang++", "-std=c++23", "4 xclang-musl 3.14"]]) {
    const out = path.join(work, `static-${path.basename(source)}-${t}`);
    if (run(tool(driver), [`--target=${t}`, std, "-O2", source, "-o", out]) === undefined) continue;
    const headers = run(tool("llvm-readelf"), ["--program-headers", "--dynamic", out]) ?? "";
    if (/INTERP|NEEDED|Dynamic section/.test(headers)) failures.push(`${out} is not a static program: ${headers}`);
    keep(t, out, expected);
    if (!runnable(t)) continue;
    const output = run(out, []);
    if (output !== undefined && !output.includes(expected)) failures.push(`${out} printed ${JSON.stringify(output)}`);
  }
  importStd(t);
  /// UBSan, the sanitizer of static programs, with its standalone runtime.
  const ubsan = path.join(work, `ubsan-${t}`);
  if (run(tool("clang++"), [`--target=${t}`, "-fsanitize=undefined", "-O1", write("ubsan.cpp", `#include <climits>
#include <cstdio>
int main(int argc, char**) { int x = INT_MAX; x += argc; std::printf("%d\\n", x); }
`), "-o", ubsan]) !== undefined) {
    keep(t, ubsan, "signed integer overflow");
    if (runnable(t)) expectReport(`-fsanitize=undefined for ${t}`, ubsan, [], "signed integer overflow");
  }
}

/// A version resource through windres, as CMake compiles a MinGW
/// project's .rc files.
const rc = write("version.rc", `#include <winver.h>
1 VERSIONINFO FILEVERSION 1,2,3,4
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904b0"
    BEGIN
      VALUE "ProductName", "xclang smoke"
    END
  END
END
`);
for (const t of targets.filter((t) => t.endsWith("mingw32"))) {
  const res = path.join(work, `version-${t}.o`);
  if (run(tool("windres"), [`--target=${t}`, rc, "-O", "coff", "-o", res]) === undefined) continue;
  run(tool("clang"), [`--target=${t}`, helloC, res, "-o", path.join(work, `resource-${t}.exe`)]);
}

/// Compressed debug sections (zlib and zstd in clang and lld), on an ELF
/// target, which every host carries.
for (const gz of ["zlib", "zstd"]) {
  run(tool("clang"), ["--target=x86_64-unknown-linux-gnu", "-g", `-gz=${gz}`, helloC, "-o", path.join(work, `gz-${gz}`)]);
}

/// Debug symbols for a program's release, by the tree's own tools: the
/// dSYM of a macOS program (dsymutil, on every host), and GSYM for every
/// target, from the DWARF of the program or of its dSYM, checked against
/// that DWARF (--verify) and holding main. One clang command compiling and
/// linking a macOS program with -g runs the tree's dsymutil too.
for (const t of targets) {
  const suffix = t.endsWith("mingw32") ? ".exe" : "";
  const object = path.join(work, `symbols-${t}.o`);
  const out = path.join(work, `symbols-${t}${suffix}`);
  if (run(tool("clang"), [`--target=${t}`, "-g", "-O1", "-c", helloC, "-o", object]) === undefined ||
      run(tool("clang"), [`--target=${t}`, object, "-o", out]) === undefined) continue;
  let dwarf = out;
  if (t.includes("apple")) {
    const dsym = `${out}.dSYM`;
    if (run(tool("dsymutil"), [out, "-o", dsym]) === undefined) continue;
    dwarf = path.join(dsym, "Contents", "Resources", "DWARF", path.basename(out));
  }
  const gsym = `${out}.gsym`;
  /// (--verify on Windows compares the DWARF's / with its own \ in paths.)
  if (run(tool("llvm-gsymutil"), ["--convert", dwarf, "--out-file", gsym, ...(windows ? [] : ["--verify"])]) === undefined) continue;
  const dump = run(tool("llvm-gsymutil"), [gsym]) ?? "";
  if (!/\bmain\b/.test(dump) || !dump.includes("hello.c")) failures.push(`${gsym} has no main of hello.c`);
}
run(tool("dsymutil"), ["--version"]);
{
  const args = ["--target=arm64-apple-macos", "-g", "-###", helloC];
  const result = spawnSync(tool("clang"), args, { encoding: "utf8", cwd: work });
  /// -### escapes Windows' backslashes.
  let dsymutil = /^ "([^"]*dsymutil[^"]*)"/m.exec(result.stderr ?? "")?.[1]?.replaceAll("\\\\", "\\");
  /// (On Windows, without the .exe Windows adds to start it.)
  if (dsymutil && windows && !dsymutil.endsWith(".exe")) dsymutil += ".exe";
  if (!dsymutil || !fs.existsSync(dsymutil) || fs.realpathSync(dsymutil) !== fs.realpathSync(tool("dsymutil"))) {
    failures.push(`clang ${args.join(" ")} runs ${dsymutil ?? "no dsymutil"}, not ${tool("dsymutil")}`);
  }
}

/// Past the config files, upstream clang's defaults: libclang's driver has
/// the same ones, and clice runs it to stand in for g++ (libstdc++).
{
  const args = ["--no-default-config", "--target=x86_64-unknown-linux-gnu", "-###", helloC];
  const result = spawnSync(tool("clang++"), args, { encoding: "utf8", cwd: work });
  if (!(result.stderr ?? "").includes('"-lstdc++"')) failures.push(`clang++ ${args.join(" ")} links no libstdc++`);
}

/// A macOS target links with ld64.lld, on macOS too (patches/0007).
{
  const args = ["--target=arm64-apple-macos", "-###", helloC];
  const result = spawnSync(tool("clang"), args, { encoding: "utf8", cwd: work });
  if (!/ld64\.lld/.test(result.stderr ?? "")) failures.push(`clang ${args.join(" ")} does not link with ld64.lld`);
}

/// ld64.lld reads .tbd stubs listing arm64e.x1, as the macOS 27 SDK's do
/// (LLVM 23.1.3; patches/0009 before), on every host: a dylib linked against
/// such a libSystem.
{
  const sdk = path.join(work, "sdk-arm64e-x1");
  fs.mkdirSync(path.join(sdk, "usr", "lib"), { recursive: true });
  fs.writeFileSync(path.join(sdk, "usr", "lib", "libSystem.tbd"), `--- !tapi-tbd
tbd-version:      4
targets:          [ arm64-macos, arm64e-macos, arm64e.x1-macos ]
install-name:     '/usr/lib/libSystem.B.dylib'
current-version:  1351
exports:
  - targets:      [ arm64-macos, arm64e-macos, arm64e.x1-macos ]
    symbols:      [ _puts ]
...
`);
  const object = path.join(work, "arm64e-x1.o");
  if (run(tool("clang"), ["--target=arm64-apple-macos", "-c", write("arm64e-x1.c", "int puts(const char*);\nint hello(void) { return puts(\"hello\"); }\n"), "-o", object]) !== undefined) {
    run(tool("ld64.lld"), ["-syslibroot", sdk, "-lSystem", "-dylib", "-arch", "arm64", "-platform_version", "macos", "15", "27",
      object, "-o", path.join(work, "libarm64e-x1.dylib")]);
  }
}

/// The macOS targets' SDK: on a macOS host the one clang finds by itself
/// (Xcode's), elsewhere the one the tree's xclang fetches into sdk/macos,
/// which clang names when it is not there (tests/sdk/macos.ts builds with it).
{
  const args = ["--target=arm64-apple-macos", "-c", helloC, "-o", path.join(work, "hello-macos.o")];
  const result = spawnSync(tool("clang"), process.platform === "darwin" ? ["-###", ...args] : args, { encoding: "utf8", cwd: work });
  const named = /sdk[\\/]macos/.test(result.stderr ?? "");
  if (process.platform === "darwin" ? named : !fs.existsSync(path.join(tree, "sdk", "macos")) && (result.status === 0 || !named)) {
    failures.push(`clang ${args.join(" ")} ${process.platform === "darwin" ? "names sdk/macos" : "without the macOS SDK"}: ${result.stderr}`);
  }
}

/// The MSVC targets: compiler-rt and, from 23.1.2.10 on, libc++ in the
/// layout lld-link searches, libc++'s modules and __config_site, and the
/// config files of clang and of clang-cl (a plain clang-cl too: none of the
/// host target's options), which read the Windows SDK the tree's xclang
/// fetches into sdk/windows (tests/sdk/msvc.ts builds with it). Without one,
/// what needs none compiles (clice's queries: -ffreestanding -undef
/// -nostdinc), with clang-cl's /WX too, as no option of the config files
/// may be reported unused (patches/0011); on Windows clang finds Visual
/// Studio, elsewhere a compile that includes the CRT stops. clang-cl
/// without the config files warns of nothing.
const release = /^set\(PACKAGE_VERSION "(.+)"\)$/m
  .exec(fs.readFileSync(path.join(tree, "lib", "cmake", "xclang", "xclang-config-version.cmake"), "utf8"))?.[1] ?? "";
const msvcLibcxx = release.split(".").map(Number).reduce((v, n) => v * 1000 + n, 0) >= 23001002010;
for (const a of ["x86_64", "aarch64"]) {
  const windowsLib = path.join(tree, "lib", "clang", fs.readdirSync(path.join(tree, "lib", "clang"))[0]!, "lib", "windows");
  const files = ["builtins", "profile", ...(a === "x86_64" ? ["asan_dynamic"] : [])].map((lib) => path.join(windowsLib, `clang_rt.${lib}-${a}.lib`));
  if (msvcLibcxx) {
    files.push(path.join(windowsLib, `libc++-${a}.lib`), path.join(windowsLib, `libc++experimental-${a}.lib`),
      path.join(tree, `${a}-pc-windows-msvc`, "lib", "libc++.modules.json"),
      path.join(tree, `${a}-pc-windows-msvc`, "share", "libc++", "v1", "std.cppm"),
      path.join(tree, "libc++", "include", `${a}-pc-windows-msvc`, "c++", "v1", "__config_site"));
  }
  for (const file of files) if (!fs.existsSync(file)) failures.push(`missing ${file}`);
}
/// libc++abi's <cxxabi.h> for the targets that have libc++abi, and not for
/// the MSVC targets, whose libc++ is on vcruntime's ABI: a program that
/// finds it there calls an __cxa_demangle no library has.
const cxxabi = write("cxxabi.cpp", "#if __has_include(<cxxabi.h>)\n#error cxxabi.h\n#endif\n");
const abi: [string, boolean][] = [[native, true]];
if (msvcLibcxx) abi.push(["x86_64-pc-windows-msvc", false], ["aarch64-pc-windows-msvc", false]);
for (const [t, found] of abi) {
  const result = spawnSync(tool("clang++"), [`--target=${t}`, "-fsyntax-only", cxxabi], { encoding: "utf8", cwd: work });
  if ((result.status !== 0) !== found) failures.push(`<cxxabi.h> ${found ? "not " : ""}found for ${t}: ${result.stderr}`);
}
/// Visual Studio through its Setup API (patches/0004), with none of a
/// Developer Command Prompt's variables, on a Windows host that has it.
const vswhere = path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Microsoft Visual Studio", "Installer", "vswhere.exe");
const noPrompt = { ...process.env };
for (const name of ["VCToolsInstallDir", "VCINSTALLDIR", "INCLUDE", "LIB"]) delete noPrompt[name];
if (!fs.existsSync(path.join(tree, "sdk", "windows"))) {
  const bare = write("bare.c", "int f(void) { return 0; }\n");
  const freestanding = write("freestanding.c", "#include <stddef.h>\n#include <stdint.h>\nint32_t f(size_t n) { return (int32_t)n; }\n");
  for (const a of ["x86_64", "aarch64"]) {
    const target = `--target=${a}-pc-windows-msvc`;
    run(tool("clang"), [target, "-ffreestanding", "-undef", "-nostdinc", "-fsyntax-only", bare]);
    run(tool("clang++"), [target, "-ffreestanding", "-fsyntax-only", "-x", "c++", freestanding]);
    run(tool("clang-cl"), [target, "/Zs", "/clang:-ffreestanding", "--", freestanding]);
    for (const args of [[target, "/Zs", "--", bare], [target, "/Zs", "/clang:-ffreestanding", "/TP", "--", freestanding]]) {
      const result = spawnSync(tool("clang-cl"), ["/WX", ...args], { encoding: "utf8", cwd: work });
      if (result.status !== 0 || /warning:/.test(result.stderr ?? "")) failures.push(`clang-cl /WX ${args.join(" ")}: ${result.stderr}`);
    }
  }
  run(tool("clang-cl"), ["/Zs", "--", bare]);
  if (windows && fs.existsSync(vswhere)) {
    for (const [driver, args] of [["clang", [helloC, "-o", "hello-msvc.exe"]], ["clang-cl", ["/Fehello-msvc-cl.exe", "--", helloC]]] as const) {
      const result = spawnSync(tool(driver), [`--target=${arch}-pc-windows-msvc`, ...args], { encoding: "utf8", cwd: work, env: noPrompt });
      const program = path.join(work, driver === "clang" ? "hello-msvc.exe" : "hello-msvc-cl.exe");
      const ran = result.status === 0 && spawnSync(program, [], { encoding: "utf8" }).stdout?.includes("hello c");
      if (!ran) failures.push(`${driver} ${args.join(" ")} without the Windows SDK finds no Visual Studio: ${result.stderr}`);
    }
    /// xclang's compiler-rt comes before Visual Studio's own clang_rt
    /// libraries (patches/0012, from 23.1.2.10): __int128 division, from
    /// the builtins, and UBSan link and run.
    if (since("23.1.2.10")) {
      const wide = write("int128.c", "int main(int argc, char **argv) { volatile __int128 n = (__int128)argc << 70; return (int)(n / 3 >> 64) == 21 ? 0 : 1; }\n");
      for (const flags of [[], ["-fsanitize=undefined"]]) {
        const out = path.join(work, `int128-msvc${flags.length ? "-ubsan" : ""}.exe`);
        const result = spawnSync(tool("clang"), [`--target=${arch}-pc-windows-msvc`, ...flags, wide, "-o", out], { encoding: "utf8", cwd: work, env: noPrompt });
        if (result.status !== 0 || spawnSync(out, []).status !== 0) {
          failures.push(`clang ${flags.join(" ")} int128.c without the Windows SDK: ${result.stderr}`);
        }
      }
    }
  } else if (!windows) {
    const result = spawnSync(tool("clang"), ["--target=x86_64-pc-windows-msvc", "-c", helloC], { encoding: "utf8", cwd: work });
    if (result.status === 0 || !/'stdio\.h' file not found/.test(result.stderr ?? "")) {
      failures.push(`clang --target=x86_64-pc-windows-msvc -c hello.c without the Windows SDK: ${result.stderr}`);
    }
  }
}
{
  const args = ["--no-default-config", "/WX", "-###", "/c", helloC];
  const result = spawnSync(tool("clang-cl"), args, { encoding: "utf8", cwd: work });
  if (result.status !== 0 || /warning:/.test(result.stderr ?? "")) failures.push(`clang-cl ${args.join(" ")}: ${result.stderr}`);
}
if (windows && fs.existsSync(vswhere)) {
  const args = ["--no-default-config", `--target=${arch}-pc-windows-msvc`, "-###", "-c", helloC];
  const result = spawnSync(tool("clang++"), args, { encoding: "utf8", cwd: work, env: noPrompt });
  if (!/VC\\\\Tools\\\\MSVC\\\\/.test(result.stderr ?? "")) failures.push(`clang++ ${args.join(" ")} finds no Visual Studio: ${result.stderr}`);
}

/// The MSVC targets' catchable types of a type thrown in a C++20 module,
/// which an importer emits, name its copy constructor: the module's BMI
/// carries the copy constructors of thrown types (patches/0019, from
/// 23.1.5.2; xclang#27). The BMI comes from the compile that also emits the
/// module's code, as xclang builds modules, and is the same bytes when
/// built again: the table is written in declaration order, with 32 types
/// in it.
{
  const types = Array.from({ length: 32 }, (_, i) => `t${i}`);
  const module = write("throws.cppm", `module;
struct gmf_error { gmf_error(); gmf_error(const gmf_error&); virtual ~gmf_error(); };
${types.map((t) => `struct ${t} { ${t}(); ${t}(const ${t}&); virtual ~${t}(); };`).join("\n")}
export module throws;
export using ::gmf_error;
export inline void call() { throw gmf_error(); }
${types.map((t) => `export inline void throw_${t}() { throw ${t}(); }`).join("\n")}
`);
  const importer = write("throws-user.cpp", "import throws;\nvoid b() { call(); }\n");
  for (const a of ["x86_64", "aarch64"]) {
    const flags = [`--target=${a}-pc-windows-msvc`, "-std=c++23"];
    const pcm = path.join(work, `throws-${a}.pcm`);
    const build = () => run(tool("clang++"), [...flags, `-fmodule-output=${pcm}`, "-c", module, "-o", path.join(work, `throws-${a}.obj`)]);
    if (build() === undefined) continue;
    const first = fs.readFileSync(pcm);
    if (build() === undefined) continue;
    if (!first.equals(fs.readFileSync(pcm))) failures.push(`the BMI of throws.cppm for ${a}-pc-windows-msvc differs when built again`);
    if (!since("23.1.5.2")) continue;
    const object = path.join(work, `throws-user-${a}.obj`);
    if (run(tool("clang++"), [...flags, `-fmodule-file=throws=${pcm}`, "-c", importer, "-o", object]) === undefined) continue;
    const symbols = (run(tool("llvm-nm"), [object]) ?? "").split(/\r?\n/).filter((line) => line.includes("_CT??_R0?AUgmf_error@@@8"));
    if (!symbols.some((line) => line.includes("??0gmf_error@@QEAA@AEBU0@@Z"))) {
      failures.push(`${a}-pc-windows-msvc: the catchable type of gmf_error, thrown in a module, has no copy constructor: ${symbols.join(", ")}`);
    }
  }
}

/// An alias template that a named module exports, and deduces arguments
/// for, deduces them in an importer that includes the class template's
/// header too: one guide, not two that make the deduction ambiguous
/// (patches/0020, from 23.1.6.1; llvm/llvm-project#245967).
if (since("23.1.6.1")) {
  write("box.hpp", `template <class T>
struct Box {
  template <class U>
  Box(U) {}
};

template <class T>
Box(T) -> Box<T>;
`);
  const module = write("err.cppm", `module;
#include "box.hpp"
export module err;
export template <class T>
using Err = Box<T>;
auto seed = Err(0);
`);
  const user = write("err-user.cpp", `#include "box.hpp"
import err;
auto result = Err(42);
`);
  const pcm = path.join(work, "err.pcm");
  if (run(tool("clang++"), ["-std=c++20", "--precompile", module, "-o", pcm]) !== undefined) {
    run(tool("clang++"), ["-std=c++20", `-fmodule-file=err=${pcm}`, "-fsyntax-only", user]);
  }
}

/// C++26 reflection (patches/0022): `-freflection` finds `<meta>` in the
/// resource directory, `^^` reflects a type, an alias, the global namespace
/// and a field, and splices of them give a type, a variable and a member.
/// A reflection argument finds `std::meta` functions unqualified, and
/// `reflect_constant` reads a constant through a reference.
/// `import std;` built with `-freflection` exports `std::meta`.
if (since("23.1.7.2")) {
  const reflection = write("reflection.cpp", `#include <meta>

struct Point { int x; int y; };
constexpr int answer = 42;
using Int = int;

static_assert(std::meta::is_type(^^int));
static_assert(std::meta::is_type_alias(^^Int));
static_assert(std::meta::dealias(^^Int) == ^^int);
static_assert(std::meta::is_namespace(^^::));
static_assert(std::meta::is_nonstatic_data_member(^^Point::y));
static_assert(std::meta::parent_of(^^Point::y) == ^^Point);
static_assert(std::meta::type_of(^^answer) == ^^const int);
static_assert(is_type(^^int) && parent_of(^^Point::x) == ^^Point);
static_assert(std::meta::reflect_constant(answer) == std::meta::reflect_constant(42));

typename [: ^^Int :] value = [: ^^answer :];
static_assert(Point{1, 2}.[: ^^Point::y :] == 2);
`);
  run(tool("clang++"), ["-std=c++26", "-freflection", "-c", reflection, "-o", path.join(work, "reflection.o")]);
  const manifest = run(tool("clang++"), ["-print-library-module-manifest-path"])?.trim();
  if (!manifest || !fs.existsSync(manifest)) {
    failures.push(`no module manifest for the reflecting std module: ${manifest}`);
  } else {
    const std = JSON.parse(fs.readFileSync(manifest, "utf8")).modules.find((m: { "logical-name": string }) => m["logical-name"] === "std");
    const pcm = path.join(work, "std-reflection.pcm");
    const flags = ["-std=c++26", "-freflection"];
    const useMeta = write("use_std_meta.cpp", `import std;

struct Point { int x; int y; };

static_assert(std::meta::nonstatic_data_members_of(^^Point, std::meta::access_context::current()).size() == 2);
static_assert(identifier_of(^^Point::y) == std::string_view("y"));
static_assert(std::meta::operators::op_plus == std::meta::op_plus);
static_assert(std::is_reflection_v<std::meta::info>);
`);
    const stdSource = path.resolve(path.dirname(manifest), std["source-path"]);
    if (run(tool("clang++"), [...flags, "-Wno-reserved-module-identifier", "--precompile", stdSource, "-o", pcm]) !== undefined) {
      run(tool("clang++"), [...flags, `-fmodule-file=std=${pcm}`, "-fsyntax-only", useMeta]);
    }
  }
}

/// The platform's C++ library (patches/0018, from 23.1.2.11): -stdlib=platform,
/// and -stdlib=libstdc++, select every target's <triple>-system.cfg, for
/// each spelling of the triple, and /clang:-stdlib=platform clang-cl's
/// <triple>-clang-cl-system.cfg; a later -stdlib=libc++ keeps the target's
/// own; a C compile takes it without a word. Natively, a C++ program builds
/// with the platform's library and runs: GCC's libstdc++ on Linux, where
/// the host has it, the SDK's libc++ on macOS, and Microsoft's STL from
/// Visual Studio on Windows without the Windows SDK (tests/sdk/msvc.ts
/// builds with the SDK's).
if (since("23.1.2.11")) {
  const which = (driver: string, args: string[]) => {
    const result = spawnSync(tool(driver), ["-###", ...args], { encoding: "utf8", cwd: work, env: noPrompt });
    return /^Configuration file: .*[\\/]([^\\/\r\n]+?)\r?$/m.exec(result.stderr ?? "")?.[1];
  };
  const spellings: [string, string][] = [
    ["x86_64-unknown-linux-gnu", "x86_64-unknown-linux-gnu"], ["aarch64-pc-linux-gnu", "aarch64-pc-linux-gnu"],
    ["x86_64-w64-mingw32", "x86_64-w64-windows-gnu"], ["aarch64-pc-windows-gnu", "aarch64-pc-windows-gnu"],
    ["arm64-apple-macos", "arm64-apple-macos"], ["x86_64-apple-darwin", "x86_64-apple-darwin"],
    ["x86_64-pc-windows-msvc", "x86_64-pc-windows-msvc"], ["aarch64-pc-windows-msvc", "aarch64-pc-windows-msvc"],
    ...musl.map((t): [string, string] => [t, t]),
  ];
  for (const [t, cfg] of spellings) {
    for (const [args, file] of [
      [["-stdlib=platform"], `${cfg}-system.cfg`],
      [["-stdlib=libstdc++"], `${cfg}-system.cfg`],
      [["-stdlib=platform", "-stdlib=libc++"], `${cfg}.cfg`],
      [[], `${cfg}.cfg`],
    ] as const) {
      const got = which("clang++", [`--target=${t}`, ...args, "-c", helloCxx]);
      if (got !== file) failures.push(`clang++ --target=${t} ${args.join(" ")} reads ${got}, not ${file}`);
    }
  }
  for (const a of ["x86_64", "aarch64"]) {
    const got = which("clang-cl", [`--target=${a}-pc-windows-msvc`, "/clang:-stdlib=platform", "/c", "--", helloCxx]);
    if (got !== `${a}-pc-windows-msvc-clang-cl-system.cfg`) failures.push(`clang-cl /clang:-stdlib=platform for ${a} reads ${got}`);
  }
  const quiet = (driver: string, args: string[]) => {
    const result = spawnSync(tool(driver), args, { encoding: "utf8", cwd: work, env: noPrompt });
    if (result.status !== 0 || /warning:/.test(result.stderr ?? "")) failures.push(`${driver} ${args.join(" ")}: ${result.stderr}`);
  };
  const bare = write("stdlib.c", "int f(void) { return 0; }\n");
  quiet("clang", ["-stdlib=platform", "-Werror", "-fsyntax-only", bare]);
  quiet("clang-cl", ["/clang:-stdlib=platform", "/WX", "/Zs", "--", bare]);

  const probe = write("stdlib.cpp", `#include <iostream>
#include <stdexcept>
int main() {
  try { throw std::runtime_error("thrown"); } catch (const std::exception& e) {
#if defined(_LIBCPP_VERSION)
    std::cout << "libc++ " << _LIBCPP_VERSION << " " << e.what() << std::endl;
#elif defined(__GLIBCXX__)
    std::cout << "libstdc++ " << e.what() << std::endl;
#elif defined(_MSVC_STL_VERSION)
    std::cout << "msvc-stl " << e.what() << std::endl;
#endif
  }
}
`);
  const platform = (target: string, expect: RegExp, needs: RegExp | undefined) => {
    const out = path.join(work, `stdlib-${target}${exe}`);
    const result = spawnSync(tool("clang++"), [`--target=${target}`, "-stdlib=platform", "-O2", probe, "-o", out], { encoding: "utf8", cwd: work, env: noPrompt });
    const output = result.status === 0 ? spawnSync(out, [], { encoding: "utf8" }).stdout ?? "" : "";
    if (!expect.test(output)) failures.push(`clang++ --target=${target} -stdlib=platform: ${JSON.stringify(output)} ${result.stderr}`);
    if (needs && result.status === 0) {
      const libs = run(process.platform === "darwin" ? tool("llvm-otool") : tool("llvm-readobj"), [process.platform === "darwin" ? "-L" : "--needed-libs", out]) ?? "";
      if (!needs.test(libs)) failures.push(`${out} does not load the platform's C++ library: ${libs}`);
    }
  };
  if (process.platform === "linux" && fs.existsSync("/usr/include/c++")) platform(native, /^libstdc\+\+ thrown/m, /libstdc\+\+\.so\.6/);
  if (process.platform === "darwin") platform(native, /^libc\+\+ (?!23)\d+ thrown/m, /\/usr\/lib\/libc\+\+\.1\.dylib/);
  if (windows && fs.existsSync(vswhere) && !fs.existsSync(path.join(tree, "sdk", "windows"))) {
    platform(`${arch}-pc-windows-msvc`, /^msvc-stl thrown/m, undefined);
  }
}

/// 3. Native: the sanitizers and libFuzzer (glibc's Linux, macOS; musl's
/// have UBSan only, above), import std, a precompiled header, ThinLTO.
function expectReport(label: string, program: string, args: string[], text: string): void {
  console.log(`+ ${program} ${args.join(" ")}`);
  const result = spawnSync(program, args, { encoding: "utf8", cwd: work });
  const output = (result.stdout ?? "") + (result.stderr ?? "");
  process.stdout.write(output.slice(-3000));
  if (!output.includes(text)) failures.push(`${label}: no "${text}" in its output`);
}
if (!windows && !muslHost) {
  const sanitized: [string, string, string, string][] = [
    ["address", `#include <sanitizer/asan_interface.h>
int main(int argc, char**) { int* p = new int[4]; int r = p[argc + 4]; delete[] p; return r; }
`, "heap-buffer-overflow", ""],
    ["thread", `#include <sanitizer/tsan_interface.h>
#include <chrono>
#include <thread>
int shared;
// The thread's write first, then main's: in this order TSan reports the race every time.
int main() { std::thread t([] { shared++; }); std::this_thread::sleep_for(std::chrono::milliseconds(100)); shared++; t.join(); return shared == 2 ? 0 : 1; }
`, "ThreadSanitizer: data race", ""],
    ["fuzzer", `#include <cstddef>
#include <cstdint>
#include <fuzzer/FuzzedDataProvider.h>
extern "C" int LLVMFuzzerTestOneInput(const uint8_t* data, size_t size) {
  FuzzedDataProvider input(data, size);
  if (input.ConsumeIntegral<char>() == 'x') { volatile int sum = input.ConsumeIntegral<int>(); (void)sum; }
  return 0;
}
`, "Done 1000 runs", "-runs=1000"],
  ];
  for (const [sanitizer, source, report, arg] of sanitized) {
    const out = path.join(work, `sanitize-${sanitizer}`);
    if (run(tool("clang++"), [`--target=${native}`, `-fsanitize=${sanitizer}`, "-g", "-O1", write(`sanitize-${sanitizer}.cpp`, source), "-o", out]) === undefined) continue;
    expectReport(`-fsanitize=${sanitizer}`, out, arg ? [arg] : [], report);
  }
}

/// libc++'s ASan build (<target>/lib/asan, usr/lib/asan on Linux), as an
/// ASan build takes it: std::string's container checks report an overflow,
/// and a program sharing an instantiation with libc++.a (std::filesystem's
/// vector<string_view>::push_back) gets no false report.
const asanLibcxx = path.join(tree, native, process.platform === "darwin" ? "" : "usr", "lib", "asan");
const asanFlags = ["-fsanitize=address", "-isystem", path.join(asanLibcxx, "include"), "-nostdlib++", path.join(asanLibcxx, "libc++.a")];
if (!windows && !muslHost) {
  const overflow = write("sanitize-string.cpp", `#include <string>
int main(int argc, char**) {
  std::string s(40, 'x');
  s.reserve(100);
  return s.data()[40 + argc];
}
`);
  const out = path.join(work, "sanitize-string");
  if (run(tool("clang++"), [`--target=${native}`, ...asanFlags, "-g", "-O0", overflow, "-o", out]) !== undefined) {
    expectReport("std::string under ASan", out, [], "container-overflow");
  }
  const shared = write("sanitize-libcxx.cpp", `#include <cstdio>
#include <filesystem>
#include <string_view>
#include <vector>
int main(int argc, char**) {
  std::vector<std::string_view> parts;
  for (int i = 0; i < argc * 9; ++i) parts.push_back(std::string_view("x"));
  auto path = std::filesystem::weakly_canonical("/nonexistent/a/b/c/d/e/f/g/h/i/j/k/l/m/n");
  std::printf("%zu %s\\n", parts.size(), path.c_str());
}
`);
  const program = path.join(work, "sanitize-libcxx");
  if (run(tool("clang++"), [`--target=${native}`, "-std=c++23", ...asanFlags, "-g", "-O0", shared, "-o", program]) !== undefined) {
    const result = spawnSync(program, [], { encoding: "utf8", cwd: work });
    if (result.status !== 0 || /AddressSanitizer/.test(result.stderr ?? "")) {
      failures.push(`libc++ under ASan: ${(result.stderr ?? "").slice(0, 2000)}`);
    }
  }
}

/// format_to into a container after an argument of 256 code units
/// (LLVM 23.1.3; patches/0006 before): no write past libc++'s stack buffer.
if (!windows && !muslHost) {
  const source = write("format-256.cpp", `#include <cstdio>
#include <format>
#include <iterator>
#include <string>
int main() {
  std::string out, cut;
  std::format_to(std::back_inserter(out), "{}!", std::string(256, 'a'));
  std::format_to_n(std::back_inserter(cut), 300, "{}!", std::string(256, 'a'));
  std::printf("%zu %zu\\n", out.size(), cut.size());
  return out.size() == 257 && cut.size() == 257 ? 0 : 1;
}
`);
  const out = path.join(work, "format-256");
  /// Debug hardening too: through format_to_n the stray write lands inside
  /// the buffer object, where ASan does not look.
  const flags = ["-std=c++23", ...asanFlags, "-D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_DEBUG", "-g", "-O0"];
  if (run(tool("clang++"), [`--target=${native}`, ...flags, source, "-o", out]) !== undefined) {
    const result = spawnSync(out, [], { encoding: "utf8", cwd: work });
    if (result.status !== 0) failures.push(`format_to after 256 code units: ${(result.stderr ?? "").slice(0, 2000)}`);
  }
}

importStd(native);

/// clang -E keeps a raw string literal of a CRLF file as compiling it does,
/// through a text-mode stream too (Windows), and the lines after it
/// (patches/0008): its output compiles to the same program.
{
  const source = write("raw-crlf.cpp", [
    "#include <cstdio>",
    "#include <cstring>",
    "#include <source_location>",
    "const char* s = R\"(a",
    "b)\";",
    "int line = std::source_location::current().line();",
    "int main() {",
    "  std::printf(\"%d %zu\\n\", line, std::strlen(s));",
    "  return line == 6 && std::strcmp(s, \"a\\nb\") == 0 ? 0 : 1;",
    "}",
    "",
  ].join("\r\n"));
  const flags = [`--target=${native}`, "-std=c++20"];
  const preprocessed = path.join(work, "raw-crlf.ii");
  const program = path.join(work, `raw-crlf${exe}`);
  if (run(tool("clang++"), [...flags, "-E", source, "-o", preprocessed]) !== undefined &&
      run(tool("clang++"), [...flags, preprocessed, "-o", program]) !== undefined) {
    run(program, []);
  }
}

const header = write("common.hpp", "#include <map>\n#include <string>\n#include <vector>\n");
const pchUser = write("pch_user.cpp", "int main() { std::map<std::string, std::vector<int>> m; return int(m.size()); }\n");
run(tool("clang++"), [`--target=${native}`, "-x", "c++-header", header, "-o", path.join(work, "common.hpp.pch")]);
run(tool("clang++"), [`--target=${native}`, "-include-pch", path.join(work, "common.hpp.pch"), pchUser, "-o", path.join(work, `pch${exe}`)]);

/// ThinLTO, compiled and linked by one command: on macOS clang passes
/// ld64.lld -object_path_lto, whose empty object needs patches/0007 for
/// the program to catch what it throws.
const lto = path.join(work, `lto${exe}`);
if (run(tool("clang++"), [`--target=${native}`, "-O2", "-flto=thin", helloCxx, "-o", lto]) !== undefined) {
  const output = run(lto, []);
  if (output !== undefined && !output.includes("hello c++")) failures.push(`${lto} printed ${JSON.stringify(output)}`);
}

for (const [dir, programs] of elsewhere) writePrograms(dir, programs);
if (failures.length) fail(`${failures.length} checks failed:\n  ${failures.join("\n  ")}`);
console.log("all checks passed");
