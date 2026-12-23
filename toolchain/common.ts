/// What every build script shares: versions, pinned downloads, targets,
/// paths, and how a toolchain tree is put together.

import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const WORK = path.resolve(process.env.XCLANG_WORK ?? path.join(ROOT, "work"));

export const LLVM_VERSION = "23.1.8";
/// The commit of llvmorg-<LLVM_VERSION>: the revision clang --version names,
/// as LLVM's own release builds do (toolchain/toolchain.ts). Without it, LLVM
/// records the commit of whatever git checkout holds the source, xclang's.
export const LLVM_COMMIT = "8bd1f7f0e77138b8a5a310dd1d74e74510aa32a3";
export const LLVM_MAJOR = LLVM_VERSION.split(".")[0];
export const MINGW_VERSION = "14.0.0";
export const MUSL_VERSION = "1.2.6";
/// The kernel whose UAPI headers the musl targets carry: the newest
/// long-term release.
export const LINUX_VERSION = "6.18";
export const MACOS_MIN = "13.0";

const GH = "https://github.com";
const LLVM = `${GH}/llvm/llvm-project/releases/download/llvmorg-${LLVM_VERSION}`;
const XCLANG = `${GH}/clice-io/xclang/releases/download`;

/// Nothing is downloaded without a pinned digest.
export const SOURCES = {
  "llvm-project": {
    url: `${LLVM}/llvm-project-${LLVM_VERSION}.src.tar.xz`,
    sha256: "3c29e3e3f31b01df916fabbbf3590bb1901e6e88f96daa1891f9722a33916433",
  },
  /// The bootstrap compiler: an xclang release, pinned and moved forward
  /// deliberately, whose Linux x64 and macOS arm64 toolchains build the next
  /// one. (23.1.2.1 itself was built by LLVM's own release builds,
  /// llvm-linux-x64 and llvm-macos-arm64.)
  "bootstrap-linux": {
    url: `${XCLANG}/23.1.7.1/xclang-23.1.7.1-x86_64-unknown-linux-gnu.tar.xz`,
    sha256: "ea62b4f6e3fc690e675bbe0eb02e8877cdb1265ab868855cedda01ac989659ac",
  },
  "bootstrap-macos": {
    url: `${XCLANG}/23.1.7.1/xclang-23.1.7.1-aarch64-apple-darwin.tar.xz`,
    sha256: "9839aca19e884d06a49fdc969da3280640efc554469bb2d401b3f3fc5d1a508a",
  },
  /// What builds xclang's own command (xclang/build.ts): a released
  /// toolchain, the C compiler and linker of every host's binary (on Linux
  /// one with the musl targets, for the musl hosts').
  "cli-linux": {
    url: `${XCLANG}/23.1.5.2/xclang-23.1.5.2-x86_64-unknown-linux-gnu.tar.xz`,
    sha256: "6eb5f493c1c2171fed2ece3da2d234d24208953e833cb042de23f269c6870579",
  },
  "cli-macos": {
    url: `${XCLANG}/23.1.2.5/xclang-23.1.2.5-aarch64-apple-darwin.tar.xz`,
    sha256: "2a6be7da6a01700e518e9f5ba085cfb1ed7ba3a7fa8ac7a7e5d0756d1d84a08e",
  },
  /// Compression for the toolchain (compressed debug sections, profiles),
  /// linked statically.
  "zlib": {
    url: `${GH}/madler/zlib/releases/download/v1.3.1/zlib-1.3.1.tar.xz`,
    sha256: "38ef96b8dfe510d42707d9c781877914792541133e1870841463bfa73f883e32",
  },
  "zstd": {
    url: `${GH}/facebook/zstd/releases/download/v1.5.7/zstd-1.5.7.tar.gz`,
    sha256: "eb33e51f49a15e023950cd7825ca74a4a2b43db8354825ac24fc1b7ee09e6fa3",
  },
  /// The allocator of the musl hosts' programs (toolchain/toolchain.ts),
  /// linked statically in place of musl's malloc.
  "mimalloc": {
    url: `${GH}/microsoft/mimalloc/archive/refs/tags/v2.5.3.tar.gz`,
    sha256: "d0e7b923533db035bbda50e1582c3a9b1d06827b03be68618d789071e024e1ee",
  },
  /// The training corpus (toolchain/pgo/train.ts).
  "abseil": {
    url: `${GH}/abseil/abseil-cpp/archive/refs/tags/20250814.1.tar.gz`,
    sha256: "1692f77d1739bacf3f94337188b78583cf09bab7e420d2dc6c5605a4f86785a1",
  },
  "sqlite": {
    url: "https://www.sqlite.org/2025/sqlite-autoconf-3500400.tar.gz",
    sha256: "a3db587a1b92ee5ddac2f66b3edb41b26f9c867275782d46c3a088977d6a5b18",
  },
  "magic_enum": {
    url: `${GH}/Neargye/magic_enum/archive/refs/tags/v0.9.7.tar.gz`,
    sha256: "b403d3dad4ef542fdc3024fa37d3a6cedb4ad33c72e31b6d9bab89dcaf69edf7",
  },
  "json": {
    url: `${GH}/nlohmann/json/releases/download/v3.12.0/json.tar.xz`,
    sha256: "42f6e95cad6ec532fd372391373363b62a14af6d771056dbfc86160e6dfff7aa",
  },
  "vulkan-headers": {
    url: `${GH}/KhronosGroup/Vulkan-Headers/archive/refs/tags/vulkan-sdk-1.4.350.0.tar.gz`,
    sha256: "70270d10bf2c1e074a06ee37a50b75d332993d1b80a1d9526eeed2da6d82ed22",
  },
  /// The benchmark (tests/bench/bench.ts): code the training never saw, and
  /// LLVM's own builds of every host, the benchmark's reference.
  "fmt": {
    url: `${GH}/fmtlib/fmt/archive/refs/tags/11.2.0.tar.gz`,
    sha256: "bc23066d87ab3168f27cef3e97d545fa63314f5c79df5ea444d41d56f962c6af",
  },
  "lua": {
    url: "https://www.lua.org/ftp/lua-5.4.7.tar.gz",
    sha256: "9fbf5e28ef86c69858f6d3d34eccc32e911c1a28b4120ff3e84aaa70cfbf1e30",
  },
  "llvm-linux-x64": {
    url: `${LLVM}/LLVM-${LLVM_VERSION}-Linux-X64.tar.zst`,
    sha256: "d14d3b1a4aa77813d489e79ea27c9dd8f9d560f6be416ece307dffaf8e3a4c0b",
  },
  /// 23.1.6 to 23.1.8 have no macOS build of LLVM's: 23.1.5's stands in.
  "llvm-macos-arm64": {
    url: `${GH}/llvm/llvm-project/releases/download/llvmorg-23.1.5/LLVM-23.1.5-macOS-ARM64.tar.zst`,
    sha256: "503de30ef90311e0b143623801b19af2250adac6d69faed65ad0051170202e3b",
  },
  "llvm-linux-arm64": {
    url: `${LLVM}/LLVM-${LLVM_VERSION}-Linux-ARM64.tar.zst`,
    sha256: "788ba56506544d98bb5a29e59ac1c80055d879faeb5b1c6c74c199a39ad68f38",
  },
  /// 23.1.8 has no Windows x64 build of LLVM's: 23.1.7's stands in.
  "llvm-windows-x64": {
    url: `${GH}/llvm/llvm-project/releases/download/llvmorg-23.1.7/clang+llvm-23.1.7-x86_64-pc-windows-msvc.tar.xz`,
    sha256: "3e54d03209f260e806a303304766ce1c8451b931f846fbfb94938416c632eac0",
  },
  "llvm-windows-arm64": {
    url: `${LLVM}/clang+llvm-${LLVM_VERSION}-aarch64-pc-windows-msvc.tar.xz`,
    sha256: "1c2350c8fee3bfc566683404e48f8c6362cf7c708c7024a4f3dde231dadc5514",
  },
  "mingw-w64": {
    url: `${GH}/mingw-w64/mingw-w64/archive/refs/tags/v${MINGW_VERSION}.tar.gz`,
    sha256: "d71cc644cd5a37c337f2719f3e0c79d89e8d8d5fb9e2952a62d3fa23623dc137",
  },
  /// The musl targets' C library, with the patches of toolchain/musl, and
  /// the kernel whose UAPI headers go next to it (toolchain/sysroot.ts).
  /// musl.libc.org is often slow and sometimes down for hours: OpenWrt's and
  /// Buildroot's source mirrors keep its releases, the same file.
  "musl": {
    url: `https://musl.libc.org/releases/musl-${MUSL_VERSION}.tar.gz`,
    sha256: "d585fd3b613c66151fc3249e8ed44f77020cb5e6c1e635a616d3f9f82460512a",
    mirrors: [
      `https://sources.openwrt.org/musl-${MUSL_VERSION}.tar.gz`,
      `https://sources.buildroot.net/musl/musl-${MUSL_VERSION}.tar.gz`,
    ],
  },
  "linux": {
    url: `https://cdn.kernel.org/pub/linux/kernel/v${LINUX_VERSION.split(".")[0]}.x/linux-${LINUX_VERSION}.tar.xz`,
    sha256: "9106a4605da9e31ff17659d958782b815f9591ab308d03b0ee21aad6c7dced4b",
  },
} as const;
export type Source = keyof typeof SOURCES;

export type Os = "linux" | "musl" | "mingw" | "darwin" | "msvc";
export type Arch = "x86_64" | "aarch64";
export type Machine = "linux" | "macos";

export interface Target {
  /// Also the name of its directory in a toolchain tree.
  triple: string;
  os: Os;
  arch: Arch;
}

/// The targets every toolchain tree carries, each with its directory: the
/// sysroot and the runtimes.
export const TARGETS: readonly Target[] = [
  { triple: "x86_64-unknown-linux-gnu", os: "linux", arch: "x86_64" },
  { triple: "aarch64-unknown-linux-gnu", os: "linux", arch: "aarch64" },
  { triple: "x86_64-w64-mingw32", os: "mingw", arch: "x86_64" },
  { triple: "aarch64-w64-mingw32", os: "mingw", arch: "aarch64" },
  { triple: "aarch64-apple-darwin", os: "darwin", arch: "aarch64" },
  { triple: "x86_64-apple-darwin", os: "darwin", arch: "x86_64" },
  { triple: "x86_64-unknown-linux-musl", os: "musl", arch: "x86_64" },
  { triple: "aarch64-unknown-linux-musl", os: "musl", arch: "aarch64" },
];

/// The machines a toolchain runs on, each with an archive that carries every
/// target: every one of TARGETS, musl's (Alpine, Void's musl flavour) with
/// static programs.
export const HOSTS: readonly Target[] = TARGETS;

/// The MSVC ABI's targets, against Microsoft's CRT and Windows SDK, which
/// the user fetches (`xclang sdk fetch windows`) into the tree's
/// sdk/windows, with xclang's libc++ (or Microsoft's STL: -stdlib=platform):
/// their libc++ and compiler-rt in lib/clang/<ver>/lib/windows, libc++'s
/// modules in their directory (toolchain/runtimes.ts), and the config
/// files. Neither a host nor one of the targets every tree is built and
/// tested with.
export const MSVC_TARGETS: readonly Target[] = [
  { triple: "x86_64-pc-windows-msvc", os: "msvc", arch: "x86_64" },
  { triple: "aarch64-pc-windows-msvc", os: "msvc", arch: "aarch64" },
];

export function target(triple: string): Target {
  const t = [...TARGETS, ...MSVC_TARGETS].find((t) => t.triple === triple);
  if (!t) fail(`unknown target ${triple}; one of: ${TARGETS.map((t) => t.triple).join(", ")}`);
  return t;
}

/// Whether the target's directory is a Linux sysroot, laid out as clang's
/// Linux driver reads it (usr/include, usr/lib): glibc's and musl's.
export function linuxSysroot(t: Target): boolean {
  return t.os === "linux" || t.os === "musl";
}

/// Whether this machine runs the target's programs: its own, and the
/// static programs of musl on Linux of the same architecture.
export function runsHere(t: Target): boolean {
  const native = machineTarget();
  return t.arch === native.arch && (t.os === native.os || (t.os === "musl" && native.os === "linux"));
}

/// Whether this is a Linux machine of musl (Alpine): Node's report names
/// the glibc it runs on, and no C library on musl.
export function muslMachine(): boolean {
  if (process.platform !== "linux") return false;
  const header = (process.report.getReport() as { header?: { glibcVersionRuntime?: string } }).header;
  return !header?.glibcVersionRuntime;
}

/// The kind of CI machine that builds for a target.
export function buildMachine(t: Target): Machine {
  return t.os === "darwin" ? "macos" : "linux";
}

/// The spelling clang's driver uses (llvm::Triple::normalize), which names
/// the target's compiler-rt directory and selects its config file.
export function normalized(t: Target): string {
  return t.os === "mingw" ? `${t.arch}-w64-windows-gnu` : t.triple;
}

/// Every spelling of the triple that should reach the target's config file:
/// for aarch64 also arm64's, Apple's and Microsoft's name of it, which
/// clang takes for every target (patches/0013 finds the runtimes of the
/// Linux and MinGW targets for it).
export function cfgNames(t: Target): string[] {
  return (t.arch === "aarch64" ? ["aarch64", "arm64"] : [t.arch]).flatMap((a) => {
    if (t.os === "mingw") return [`${a}-w64-windows-gnu`, `${a}-pc-windows-gnu`];
    /// unknown: clang's spelling of x86_64-windows-msvc.
    if (t.os === "msvc") return [`${a}-pc-windows-msvc`, `${a}-unknown-windows-msvc`];
    /// macosx: clang's name for a versioned macos triple (macos14.0).
    if (t.os === "darwin") return [`${a}-apple-darwin`, `${a}-apple-macos`, `${a}-apple-macosx`];
    /// pc: the vendor of GCC's triple on some distributions (Gentoo).
    const env = t.os === "musl" ? "musl" : "gnu";
    return [`${a}-unknown-linux-${env}`, `${a}-pc-linux-${env}`];
  });
}

export function machine(): Machine {
  return process.platform === "darwin" ? "macos" : "linux";
}

/// The target that runs natively on this machine.
export function machineTarget(): Target {
  const arch: Arch = os.arch() === "arm64" ? "aarch64" : "x86_64";
  const o: Os = process.platform === "darwin" ? "darwin" : muslMachine() ? "musl" : "linux";
  return TARGETS.find((t) => t.os === o && t.arch === arch)!;
}

export function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

export function run(cmd: string, args: string[], options: SpawnSyncOptions = {}): void {
  console.log(`+ ${[cmd, ...args].join(" ")}`);
  const result = spawnSync(cmd, args, { stdio: "inherit", ...options });
  if (result.status !== 0) {
    fail(`${cmd} exited with ${result.status ?? result.signal}`);
  }
}

export function capture(cmd: string, args: string[], options: SpawnSyncOptions = {}): string {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 1 << 30,
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });
  if (result.status !== 0) fail(`${cmd} ${args.join(" ")} exited with ${result.status}`);
  return result.stdout.toString();
}

/// Download a pinned source once into work/downloads, checking its digest;
/// from its mirrors, in order, when its own server fails it.
export async function fetchSource(name: Source): Promise<string> {
  const { url, sha256, mirrors = [] }: { url: string; sha256: string; mirrors?: readonly string[] } = SOURCES[name];
  const dest = path.join(WORK, "downloads", url.slice(url.lastIndexOf("/") + 1));
  if (fs.existsSync(dest) && (await sha256Of(dest)) === sha256) return dest;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const partial = `${dest}.part`;
  const errors: string[] = [];
  for (const from of [url, ...mirrors]) {
    try {
      const actual = await download(from, partial);
      if (actual === sha256) {
        fs.renameSync(partial, dest);
        return dest;
      }
      errors.push(`${from}: sha256 ${actual}, expected ${sha256}`);
    } catch (error) {
      errors.push(`${from}: ${error instanceof Error ? error.message : error}`);
    }
    fs.rmSync(partial, { force: true });
    console.error(errors[errors.length - 1]);
  }
  fail(errors.join("\n"));
}

/// One URL into `file`; its sha256. A server (musl.libc.org, say) does not
/// always answer a CI runner at the first try: three tries, a network error
/// or an HTTP 5xx starting the download again.
async function download(url: string, file: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    console.error(`downloading ${url}${attempt > 1 ? ` (try ${attempt})` : ""}`);
    let status = 0;
    try {
      const hash = createHash("sha256");
      const response = await fetch(url);
      status = response.status;
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      await pipeline(
        Readable.fromWeb(response.body as WebReadableStream),
        new Transform({
          transform(chunk, _encoding, done) {
            hash.update(chunk);
            done(null, chunk);
          },
        }),
        fs.createWriteStream(file),
      );
      return hash.digest("hex");
    } catch (error) {
      /// An HTTP 4xx is the server's answer: no try again.
      if (attempt === 3 || (status >= 400 && status < 500)) throw error;
      console.error(`${url}: ${error instanceof Error ? error.message : error}`);
      await new Promise((resolve) => setTimeout(resolve, 15_000 * attempt));
    }
  }
}

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

/// Run tar on the decompressed stream of an archive. The decompressor is
/// explicit: LLVM's .tar.zst releases use a long window that a plain
/// `zstd -d` (what tar would start) refuses.
function tarStream(archive: string, args: string[], output: "inherit" | "pipe"): string {
  /// tar reads xz and gzip itself; LLVM's .tar.zst needs zstd's long
  /// window, so zstd streams it. (Streamed xz dies of SIGPIPE on macOS,
  /// whose tar stops reading at the end-of-archive marker.)
  const script = archive.endsWith(".zst")
    ? `set -o pipefail; zstd -dc --long=31 "$0" | tar -f - "$@"`
    : `tar -f "$0" "$@"`;
  console.log(`+ ${archive.endsWith(".zst") ? `zstd -dc --long=31 ${archive} | tar` : `tar -f ${archive}`} ${args.join(" ")}`);
  const result = spawnSync("bash", ["-c", script, archive, ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 30,
    stdio: ["ignore", output, "inherit"],
  });
  if (result.status !== 0) fail(`unpacking ${archive} exited with ${result.status}`);
  return result.stdout ?? "";
}

/// Unpack a tarball (gz, xz or zst) into dest, dropping the leading
/// directory; `keep` selects members by their path below it.
export function extract(archive: string, dest: string, keep?: (member: string) => boolean): void {
  fs.mkdirSync(dest, { recursive: true });
  const args = ["-x", "-C", dest, "--strip-components=1"];
  if (keep) {
    const members = tarStream(archive, ["-t"], "pipe")
      .split("\n")
      .filter((m) => m && !m.endsWith("/"))
      .filter((m) => keep(m.slice(m.indexOf("/") + 1)));
    const list = path.join(dest, ".members");
    fs.writeFileSync(list, members.join("\n") + "\n");
    tarStream(archive, [...args, "-T", list], "inherit");
    fs.rmSync(list);
  } else {
    tarStream(archive, args, "inherit");
  }
}

/// The patches of patches/, in the order of their directories: each
/// directory holds one .patch against llvm-project and its README.
export function patches(): { name: string; file: string }[] {
  const dir = path.join(ROOT, "patches");
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const files = fs.readdirSync(path.join(dir, name)).filter((f) => f.endsWith(".patch"));
      if (files.length !== 1) fail(`patches/${name} holds ${files.length} .patch files, not one`);
      return { name, file: path.join(dir, name, files[0]) };
    });
}

/// The llvm-project source tree with the patches applied, unpacked once.
/// A tree patched by another series (its .xclang-patches differs) is
/// unpacked again.
export async function llvmSource(): Promise<string> {
  const src = path.join(WORK, "src", `llvm-project-${LLVM_VERSION}`);
  const series = patches()
    .map((p) => `${p.name} ${createHash("sha256").update(fs.readFileSync(p.file)).digest("hex")}\n`)
    .join("");
  const stamp = path.join(src, ".xclang-patches");
  const current = fs.existsSync(stamp) ? fs.readFileSync(stamp, "utf8") : undefined;
  if (current !== series || !fs.existsSync(path.join(src, "llvm", "CMakeLists.txt"))) {
    fs.rmSync(src, { recursive: true, force: true });
    extract(await fetchSource("llvm-project"), src);
    /// No fuzz: a patch applies where it was made or fails.
    for (const p of patches()) run("patch", ["-p1", "-F0", "--forward", "--silent", "-i", p.file], { cwd: src });
    fs.writeFileSync(stamp, series);
  }
  return src;
}

export function resourceDir(tree: string): string {
  return path.join(tree, "lib", "clang", LLVM_MAJOR);
}

/// Merge src into dest, keeping symlinks as they are.
export function copyTree(src: string, dest: string): void {
  fs.cpSync(src, dest, { recursive: true, force: true, verbatimSymlinks: true });
}

/// A toolchain tree at dest: the programs and resource headers of the tree
/// `programs` (the bootstrap, or a build here), the target directories,
/// shared headers and compiler-rt of every tree in `parts`, and the config
/// files for a tree of `host` (this machine's by default). The programs'
/// own compiler-rt is left out, so every runtime in the tree is one built
/// here.
export function makeTree(dest: string, programs: string, parts: string[] = [], host: Os = machineTarget().os): string {
  fs.rmSync(dest, { recursive: true, force: true });
  copyTree(path.join(programs, "bin"), path.join(dest, "bin"));
  fs.mkdirSync(path.join(dest, "lib"), { recursive: true });
  for (const entry of fs.readdirSync(path.join(programs, "lib"))) {
    if (entry !== "clang") copyTree(path.join(programs, "lib", entry), path.join(dest, "lib", entry));
  }
  copyTree(path.join(resourceDir(programs), "include"), path.join(resourceDir(dest), "include"));
  for (const part of parts) {
    /// Every target's shared headers are the same files.
    for (const dir of SHARED_HEADERS) {
      const files = fs.existsSync(path.join(part, dir)) ? fs.readdirSync(path.join(part, dir), { recursive: true }) as string[] : [];
      const differ = files.filter((f) => fs.statSync(path.join(part, dir, f)).isFile() &&
        fs.existsSync(path.join(dest, dir, f)) && !sameFile(path.join(part, dir, f), path.join(dest, dir, f)));
      if (differ.length) fail(`${part} has other ${dir} than the targets before it: ${differ.join(", ")}`);
    }
    copyTree(part, dest);
  }
  shareHeaders(dest);
  writeConfigs(dest, host);
  return dest;
}

function sameFile(a: string, b: string): boolean {
  return fs.readFileSync(a).equals(fs.readFileSync(b));
}

/// The directories of headers that targets share (shareHeaders).
const SHARED_HEADERS = ["libc++/include/c++/v1", "mingw-w64/include"];

/// libc++abi's headers, which libc++'s install puts with its own: of every
/// target but the MSVC ones, whose libc++ is on vcruntime's ABI and has no
/// __cxa_demangle for a <cxxabi.h> to declare (shareHeaders).
const LIBCXXABI_HEADERS = ["cxxabi.h", "__cxxabi_config.h"];

/// The directory of a target's own libc++ headers: its __config_site.
export function libcxxTargetDir(tree: string, t: Target): string {
  return path.join(tree, "libc++", "include", normalized(t), "c++", "v1");
}

/// The headers that every target of a kind has alike, once in the tree,
/// without links, which Windows archives hold none of:
///
///   libc++/include/c++/v1/            libc++'s headers, of every target
///   libc++/include/<target>/c++/v1/   a target's __config_site, and any
///                                     other of its libc++ headers that
///                                     differs; <target> is clang's
///                                     spelling (normalized()); and
///                                     libc++abi's headers, of the targets
///                                     that have libc++abi
///   mingw-w64/include/                mingw-w64's headers, of both
///                                     Windows targets
///
/// libc++/ is LLVM's per-target layout under a prefix of its own: clang's
/// drivers look for libc++ in the tree's include/c++/v1 by themselves (the
/// macOS one before the SDK's), and would find it there without the
/// config files too, with no __config_site. The config files name these
/// (toolchain/config/). They are moved there from where the runtimes'
/// builds install them, <target>[/usr]/include/c++/v1 and a MinGW
/// target's include; a header of a target that differs from the one
/// already shared stays the target's own. A tree laid out so already is
/// left as it is, but for libc++abi's headers, which a tree of before
/// 23.1.2.12 shares with the MSVC targets.
export function shareHeaders(tree: string): void {
  /// Move from's files into shared, or into own those that differ from
  /// shared's (null: leave them in from); then remove from's empty
  /// directories.
  const move = (from: string, shared: string, own: string | null, mine: (file: string) => boolean = () => false) => {
    if (!fs.existsSync(from)) return;
    for (const file of (fs.readdirSync(from, { recursive: true }) as string[]).sort()) {
      const src = path.join(from, file);
      if (!fs.lstatSync(src).isFile()) continue;
      const there = path.join(shared, file);
      const to = mine(file) || (fs.existsSync(there) && !sameFile(src, there)) ? own : there;
      if (to === there && fs.existsSync(there)) fs.rmSync(src);
      else if (to !== null) {
        const dest = to === there ? there : path.join(to, file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.renameSync(src, dest);
      }
    }
    const prune = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory()) prune(path.join(dir, entry.name));
      if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    };
    prune(from);
  };
  for (const t of [...TARGETS, ...MSVC_TARGETS]) {
    const include = path.join(tree, t.triple, linuxSysroot(t) ? "usr" : "", "include");
    move(path.join(include, "c++", "v1"), path.join(tree, ...SHARED_HEADERS[0]!.split("/")), libcxxTargetDir(tree, t),
      (file) => file === "__config_site");
    const cxx = path.join(include, "c++");
    if (fs.existsSync(cxx) && fs.readdirSync(cxx).length === 0) fs.rmdirSync(cxx);
    if (t.os === "mingw") move(include, path.join(tree, ...SHARED_HEADERS[1]!.split("/")), null);
    else if (fs.existsSync(include) && fs.readdirSync(include).length === 0) fs.rmdirSync(include);
  }
  for (const name of LIBCXXABI_HEADERS) {
    const shared = path.join(tree, ...SHARED_HEADERS[0]!.split("/"), name);
    if (!fs.existsSync(shared)) continue;
    for (const t of TARGETS) {
      const own = libcxxTargetDir(tree, t);
      if (fs.existsSync(path.join(own, "__config_site"))) fs.copyFileSync(shared, path.join(own, name));
    }
    fs.rmSync(shared);
  }
}

/// Install the per-target clang config files (toolchain/config/) into tree/bin.
/// clang reads bin/<triple>.cfg for the target it compiles for, so every target
/// directory of the tree works with a bare --target; clang-cl reads
/// bin/<triple>-clang-cl.cfg. The macOS targets' files differ by the tree's
/// host: Apple's SDK is Xcode's on macOS, the fetched one in the tree's
/// sdk/macos elsewhere. So do the MSVC targets': on Windows, clang finds
/// Visual Studio by itself when no SDK is in use. Theirs read the SDK in use
/// from bin/<triple>-sdk.cfg and bin/<triple>-clang-cl-sdk.cfg, which say
/// none here and which xclang sdk (xclang/) writes. They name libc++ where the
/// tree has it (since 23.1.2.10): the config files of a release before it,
/// repacked, stay with Microsoft's STL.
///
/// Each file has a second one, bin/<triple>-system.cfg (and
/// <triple>-clang-cl-system.cfg), which a -stdlib= of another library than
/// libc++ selects (patches/0018): the platform's C++ library in place of
/// xclang's libc++, and for Linux, musl and MinGW the sysroot it comes with,
/// the host's or --sysroot's, in place of the tree's. It keeps the SDK, the
/// linker and the C runtime of the target's own file.
export function writeConfigs(tree: string, host: Os): void {
  const bin = path.join(tree, "bin");
  fs.mkdirSync(bin, { recursive: true });
  const config = (name: string, t: Target) => fs
    .readFileSync(path.join(import.meta.dirname, "config", name), "utf8")
    .replaceAll("@TRIPLE@", t.triple)
    .replaceAll("@NORMALIZED@", normalized(t))
    .replaceAll("@ARCH@", t.arch)
    .replaceAll("@MACOS_MIN@", MACOS_MIN);
  /// Off Windows, the MSVC targets' SDK is the tree's sdk/windows, whatever
  /// the machine has.
  const libcxx = (t: Target) => fs.existsSync(path.join(libcxxTargetDir(tree, t), "__config_site"));
  const msvc = (name: string, t: Target, system: boolean) => (host === "mingw" ? "" : config(`${name}-sysroot.cfg`, t)) +
    config(`${name}.cfg`, t) + (!system && libcxx(t) ? config(`${name}-libcxx.cfg`, t) : "");
  const write = (name: string, own: string, system: string) => {
    fs.writeFileSync(path.join(bin, `${name}.cfg`), own);
    fs.writeFileSync(path.join(bin, `${name}-system.cfg`), system);
  };
  for (const t of MSVC_TARGETS) {
    for (const name of cfgNames(t)) {
      write(name, msvc("msvc", t, false), msvc("msvc", t, true));
      write(`${name}-clang-cl`, msvc("msvc-clang-cl", t, false), msvc("msvc-clang-cl", t, true));
    }
    for (const sdk of [`${t.triple}-sdk.cfg`, `${t.triple}-clang-cl-sdk.cfg`]) {
      fs.writeFileSync(path.join(bin, sdk), config("msvc-no-sdk.cfg", t));
    }
  }
  for (const t of TARGETS) {
    /// clang-cl looks for <default target>-clang-cl.cfg first, then
    /// <default target>.cfg, before it turns to the MSVC target: a plain
    /// clang-cl reads the clang-cl file of the MSVC target of its
    /// architecture, and none of the host target's options.
    const m = MSVC_TARGETS.find((m) => m.arch === t.arch)!;
    /// macOS: the SDK, the deployment target and the linker, then xclang's
    /// libc++; the system's is the SDK's.
    const own = t.os === "darwin"
      ? config(host === "darwin" ? "darwin-xcode.cfg" : "darwin-sdk.cfg", t) + config("darwin.cfg", t)
      : "";
    for (const name of cfgNames(t)) {
      if (t.os === "darwin") write(name, own + config("darwin-libcxx.cfg", t), own);
      else write(name, config(`${t.os}.cfg`, t), config(`${t.os}-system.cfg`, t));
      write(`${name}-clang-cl`, msvc("msvc-clang-cl", m, false), msvc("msvc-clang-cl", m, true));
    }
  }
}

/// xclang's CMake package for its users (packages/cmake) in dest, as a
/// toolchain tree's lib/cmake/xclang holds it: find_package(xclang), its
/// version, the toolchain file, and what builds the runtimes from source
/// (runtimes.cmake, with the CMake caches of toolchain/runtimes.ts' builds
/// of libc++ and compiler-rt). (xclang.cmake, which downloads a toolchain,
/// is used from a checkout of the release's tag.)
export function writeCMakePackage(dest: string, version: string): void {
  const source = path.join(ROOT, "packages", "cmake");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const file of ["xclang-config.cmake", "toolchain.cmake", "runtimes.cmake"]) {
    fs.copyFileSync(path.join(source, file), path.join(dest, file));
  }
  for (const cache of ["cxx", "compiler-rt"]) {
    fs.copyFileSync(path.join(import.meta.dirname, "cmake", "caches", `${cache}.cmake`), path.join(dest, `runtimes-${cache}.cmake`));
  }
  const template = fs.readFileSync(path.join(source, "xclang-config-version.cmake.in"), "utf8");
  fs.writeFileSync(path.join(dest, "xclang-config-version.cmake"),
    template.replaceAll("@VERSION@", version).replaceAll("@MAJOR@", version.split(".")[0]!));
}

/// CMake arguments that build for `t` with the toolchain tree at `tree`.
export function cmakeToolchainArgs(tree: string, t: Target): string[] {
  return [
    `-DCMAKE_TOOLCHAIN_FILE=${path.join(import.meta.dirname, "cmake", "toolchain.cmake")}`,
    `-DXCLANG_ROOT=${tree}`,
    `-DXCLANG_TARGET=${t.triple}`,
    `-DXCLANG_TARGET_OS=${t.os}`,
    `-DXCLANG_TARGET_ARCH=${t.arch}`,
    `-DXCLANG_MACOS_MIN=${MACOS_MIN}`,
    ...(t.os === "msvc" ? [`-DXCLANG_WINSYSROOT=${path.join(tree, "sdk", "windows")}`] : []),
  ];
}

export function jobs(): string {
  return String(os.availableParallelism());
}
