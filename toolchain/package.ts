/// Put one host's release archives together in work/dist, as .tar.xz:
///
///   xclang-<version>-<host>      the toolchain of work/out/toolchain-<host>,
///                                with every target of work/out/runtimes-*,
///                                the runtimes' sources in libc++/src
///                                (toolchain/runtimes-src.ts), and the CMake
///                                package in lib/cmake/xclang
///   libclang-<version>-<host>    work/out/libclang-<host>, with
///                                clang-include-cleaner's public headers
///                                from the pinned llvm-project source
///   libclang-<version>-<host>-asan  work/out/libclang-<host>-asan, if built,
///                                   with the same headers
///   llvm-option-inc-<version>    Linux x64 only: clang's, lld's, llvm-lib's
///                                and llvm-dlltool's option tables
///
/// With --cli <dir>, the toolchain carries xclang's own command, bin/xclang,
/// from <dir>/cli-<host> (xclang/build.ts), as every release's since
/// 23.1.2.7 does; without it, it does not.
///
/// Every archive has share/licenses: the license files of what it holds,
/// a README.md and an SPDX document of them (toolchain/licenses.ts).
///
/// A Windows toolchain has no links at all: its aliases are small programs
/// (toolchain/launcher/alias.c, put there by toolchain/toolchain.ts), and
/// the Linux sysroots have none (toolchain/sysroot.ts). No two paths differ
/// only in case.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import * as common from "./common.ts";
import * as licenses from "./licenses.ts";
import { runtimesSources } from "./runtimes-src.ts";

const { values } = parseArgs({
  options: {
    host: { type: "string" },
    revision: { type: "string", default: "1" },
    cli: { type: "string" },
  },
});
if (!values.host) common.fail("--host <triple> [--revision <n>] [--cli <dir>]");
const host = common.target(values.host);
const version = `${common.LLVM_VERSION}.${values.revision}`;
const out = path.join(common.WORK, "out");
const dist = path.join(common.WORK, "dist");
fs.mkdirSync(dist, { recursive: true });

const date = licenses.sourceDate();
const llvmLibraries = "LLVM's and clang's libraries and headers (clang-tidy's and clang-include-cleaner's too), clang's resource headers";
const libclangLicenses = async () => [
  licenses.xclang(version, "xclang's build of it, and lib/cmake/xclang"),
  await licenses.llvmProject(llvmLibraries),
  ...await licenses.compression(host),
  ...host.os === "mingw" ? [await licenses.mingwW64("the C runtime's headers the libraries are compiled with")] : [],
];

const runtimes = fs.readdirSync(out).filter((d) => d.startsWith("runtimes-")).map((d) => path.join(out, d));
/// One per Linux (glibc and musl) and MinGW target, one for both macOS
/// targets, one for both MSVC targets.
if (runtimes.length !== 8) common.fail(`expected the runtimes of all targets in ${out}, found ${runtimes.length}`);

/// The archives are reproducible: the same files make the same bytes,
/// whatever the machine, the files' times and permissions, the umask, the
/// directory or the number of threads. tar lists the files sorted by name,
/// with the commit's time (SOURCE_DATE_EPOCH), no owner, 755 or 644, hard
/// links as files, and no pax headers (GNU format). xz always compresses
/// multi-threaded (one thread is -T+1: -T1 would be its single-threaded
/// compressor, whose output differs), in blocks of a fixed size, so its
/// output does not depend on the number of threads (XCLANG_XZ_THREADS, the
/// processors' by default); --no-adjust makes it fail rather than switch
/// to the single-threaded one for lack of memory.
const xzThreads = process.env.XCLANG_XZ_THREADS === "1" ? "+1" : process.env.XCLANG_XZ_THREADS ?? "0";
const epoch = Math.floor(date.getTime() / 1000);

function archive(dir: string, name: string): void {
  const file = path.join(dist, `${name}.tar.xz`);
  common.run("bash", ["-c", [
    "set -o pipefail;",
    `LC_ALL=C tar --sort=name --format=gnu --owner=0 --group=0 --numeric-owner --mtime=@${epoch}`,
    `--mode=a+rX,u+w,go-w --hard-dereference -C "$0" -cf - "$1"`,
    `| xz -9 -T${xzThreads} --block-size=192MiB --no-adjust > "$2"`,
  ].join(" "), path.dirname(dir), path.basename(dir), file]);
}

const toolchain = path.join(out, `toolchain-${host.triple}`);
if (!fs.existsSync(path.join(toolchain, "bin"))) common.fail(`missing ${toolchain}`);
const tree = common.makeTree(path.join(common.WORK, "package", host.triple, "xclang"), toolchain, runtimes, host.os);
fs.copyFileSync(path.join(common.ROOT, "LICENSE"), path.join(tree, "LICENSE"));
/// The sources the CMake package and the Bazel module build the runtimes
/// from, for the variants the prebuilt ones are not: once per tree, next
/// to libc++'s headers.
await runtimesSources(path.join(tree, "libc++", "src"));
/// find_package(xclang) and the toolchain file (packages/cmake).
common.writeCMakePackage(path.join(tree, "lib", "cmake", "xclang"), version);
/// windres, the name CMake looks for to compile a MinGW project's .rc
/// files (Modules/Platform/Windows-GNU.cmake), is llvm-windres: on Windows
/// a copy of its launcher, which passes on the name it runs under.
const bin = path.join(tree, "bin");
if (host.os === "mingw") fs.copyFileSync(path.join(bin, "llvm-windres.exe"), path.join(bin, "windres.exe"));
else fs.symlinkSync("llvm", path.join(bin, "windres"));
/// ASan's DLLs of the x64 Windows targets, MinGW's and MSVC's, also in the
/// x64 Windows toolchain's bin/, as llvm-mingw has MinGW's and Visual
/// Studio has MSVC's: an ASan program finds them there where the toolchain
/// is on PATH (conda's activation, pixi), and elsewhere beside itself.
if (host.triple === "x86_64-w64-mingw32") {
  const lib = path.join(common.resourceDir(tree), "lib");
  for (const [dir, dll] of [[common.normalized(host), "libclang_rt.asan_dynamic.dll"], ["windows", "clang_rt.asan_dynamic-x86_64.dll"]]) {
    fs.copyFileSync(path.join(lib, dir!, dll!), path.join(bin, dll!));
  }
}
const cliLicenses: licenses.Component[] = [];
if (values.cli) {
  const name = host.os === "mingw" ? "xclang.exe" : "xclang";
  const built = path.join(values.cli, `cli-${host.triple}`, name);
  if (!fs.existsSync(built)) common.fail(`missing ${built}`);
  fs.copyFileSync(built, path.join(bin, name));
  fs.chmodSync(path.join(bin, name), 0o755);
  cliLicenses.push(...licenses.collected(path.join(values.cli, `cli-${host.triple}`, "licenses")));
}
licenses.write(tree, `xclang-${version}-${host.triple}`, version, [
  licenses.xclang(version, "xclang's config files, CMake package (lib/cmake/xclang) and xclang command (bin/xclang)"),
  await licenses.llvmProject("clang, lld and the LLVM tools in bin/, clang's resource headers, libc++, " +
    "libc++abi, libunwind and compiler-rt of every target, and their sources in libc++/src"),
  ...await licenses.compression(host),
  ...await licenses.allocator(host),
  ...licenses.linuxSysroots(),
  await licenses.musl(),
  await licenses.mingwW64("the Windows targets' headers, CRT and winpthreads, which Windows hosts' programs link too"),
  ...cliLicenses,
], date);
const files = fs.readdirSync(tree, { recursive: true }) as string[];
if (host.os === "mingw") {
  const links = files.filter((f) => fs.lstatSync(path.join(tree, f)).isSymbolicLink());
  if (links.length) common.fail(`symlinks in a Windows toolchain: ${links.join(", ")}`);
}
/// Every archive unpacks on case-insensitive file systems too: Windows and
/// macOS hosts, and conda packages of the targets shared by all hosts.
const seen = new Map<string, string>();
const clashes = files.filter((f) => seen.get(f.toLowerCase()) !== undefined || !seen.set(f.toLowerCase(), f));
if (clashes.length) common.fail(`paths alike but for case: ${clashes.map((f) => `${f} (${seen.get(f.toLowerCase())})`).join(", ")}`);
archive(tree, `xclang-${version}-${host.triple}`);

/// The option tables (toolchain/toolchain.ts), the same from every host:
/// Linux x64's are published, the source of a noarch package.
if (host.triple === "x86_64-unknown-linux-gnu") {
  const tables = path.join(out, `libclang-${host.triple}`, "include", "llvm-options-td");
  if (!fs.existsSync(tables)) common.fail(`missing ${tables}`);
  const dir = path.join(common.WORK, "package", host.triple, "llvm-option-inc");
  fs.rmSync(dir, { recursive: true, force: true });
  common.copyTree(tables, path.join(dir, "include", "llvm-options-td"));
  licenses.write(dir, `llvm-option-inc-${version}`, version, [
    licenses.xclang(version, "xclang's build of them"),
    await licenses.llvmProject("clang's, lld's, llvm-lib's and llvm-dlltool's option tables, TableGen's output of LLVM's sources"),
  ], date);
  archive(dir, `llvm-option-inc-${version}`);
}

/// clang-include-cleaner's public headers, which LLVM's CMake does not
/// install even though libclangIncludeCleaner.a is built and exported:
/// pure static headers from the pinned llvm-project archive, unpacked once
/// and copied into every libclang variant (repacks and full rebuilds alike).
const INCLUDE_CLEANER_HEADERS = ["Analysis.h", "IncludeSpeller.h", "Record.h", "Types.h"];

async function includeCleanerHeaders(): Promise<string> {
  const stage = path.join(common.WORK, "package", host.triple, "include-cleaner");
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  const archive = await common.fetchSource("llvm-project");
  const top = `llvm-project-${common.LLVM_VERSION}.src`;
  const tar = process.platform === "win32" ? "C:\\Windows\\System32\\tar.exe" : "tar";
  common.run(tar, [
    "-xf", archive, "-C", stage, "--strip-components=4",
    `${top}/clang-tools-extra/include-cleaner/include/clang-include-cleaner`,
  ]);
  const headers = path.join(stage, "clang-include-cleaner");
  const missing = INCLUDE_CLEANER_HEADERS.filter((h) => !fs.existsSync(path.join(headers, h)));
  if (missing.length) common.fail(`clang-include-cleaner headers missing from llvm-project: ${missing.join(", ")}`);
  return headers;
}

const libclangVariants = ["", "-asan"].filter((v) => fs.existsSync(path.join(out, `libclang-${host.triple}${v}`)));
const includeCleaner = libclangVariants.length ? await includeCleanerHeaders() : undefined;
for (const variant of libclangVariants) {
  const libclang = path.join(out, `libclang-${host.triple}${variant}`);
  for (const config of ["lib/cmake/llvm/LLVMConfig.cmake", "lib/cmake/clang/ClangConfig.cmake"]) {
    if (!fs.existsSync(path.join(libclang, config))) common.fail(`no ${config} in ${libclang}`);
  }
  const dir = path.join(common.WORK, "package", host.triple, `libclang${variant}`);
  fs.rmSync(dir, { recursive: true, force: true });
  common.copyTree(libclang, dir);
  common.copyTree(includeCleaner!, path.join(dir, "include", "clang-include-cleaner"));
  licenses.write(dir, `libclang-${version}-${host.triple}${variant}`, version, await libclangLicenses(), date);
  archive(dir, `libclang-${version}-${host.triple}${variant}`);
}

for (const file of fs.readdirSync(dist)) {
  console.log(`${(fs.statSync(path.join(dist, file)).size / 1048576).toFixed(0).padStart(6)} MB  ${file}`);
}
