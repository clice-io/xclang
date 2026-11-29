# Toolchain Structure

`clang` locates each target's sysroot, headers, runtimes and linker through a
plain-text config file in `bin/` rather than defaults compiled into the
compiler. `clang`, `lld` and most binary tools share one multicall executable
(`llvm`), and the sysroots and shared headers are plain directories without
symbolic links on Windows or in the Linux sysroots. Passing
`--target=<triple>` is therefore the whole difference between a native and a
cross build, `-stdlib=platform` switches to the platform's C++ library, and
`--no-default-config` restores a bare upstream `clang`
([cross-compiling](../guide/cross-compiling.md#how-clang-finds-a-target-s-files),
[archive layout](../reference/layout.md)).

## A Config File per Target

When compiling or linking for a target, `clang` searches `bin/` next to its
own executable for `<triple>.cfg` (`clang-cl` searches for
`<triple>-clang-cl.cfg`) and prepends the file's flags to the command line.
For `--target=aarch64-w64-mingw32`, `clang` normalizes the triple and reads
`aarch64-w64-windows-gnu.cfg`. `toolchain/common.ts` writes a config file into
`bin/` for every accepted spelling of each target:

| target | config files in `bin/` |
|---|---|
| Linux (glibc) | `<arch>-unknown-linux-gnu.cfg`, `<arch>-pc-linux-gnu.cfg` |
| Linux (musl) | `<arch>-unknown-linux-musl.cfg`, `<arch>-pc-linux-musl.cfg` |
| Windows (MinGW) | `<arch>-w64-windows-gnu.cfg`, `<arch>-pc-windows-gnu.cfg` |
| macOS | `<arch>-apple-darwin.cfg`, `<arch>-apple-macos.cfg`, `<arch>-apple-macosx.cfg` |
| Windows (MSVC) | `<arch>-pc-windows-msvc.cfg`, `<arch>-unknown-windows-msvc.cfg`, and for `clang-cl` `<spelling>-clang-cl.cfg` |

`<arch>` is `x86_64`, or for 64-bit Arm both `aarch64` and `arm64`. Because
`compiler-rt` installs its libraries under the canonical `<arch>-unknown-linux-*`
and `<arch>-w64-windows-gnu` directory names,
[patch 0013](../reference/patches.md) maps the `-pc-` and `arm64-` spellings of
the Linux and MinGW targets back to that runtime directory.

Each target config file sets the following options
([`toolchain/config/`](https://github.com/clice-io/xclang/tree/main/toolchain/config)):

| target | options in `<spelling>.cfg` |
|---|---|
| Linux (glibc) | `--sysroot=<CFGDIR>/../<triple>`, `-stdlib++-isystem` for the target's `__config_site` and shared `libc++` headers, `-rtlib=compiler-rt -unwindlib=libunwind -stdlib=libc++`, `-static-libstdc++ -static-libgcc`, `-fuse-ld=lld` |
| Linux (musl) | the same with `-static` in place of `-static-libstdc++ -static-libgcc`, linking `musl` statically as well ([musl targets](../guide/cross-compiling.md#musl-targets)) |
| Windows (MinGW) | `--sysroot=<CFGDIR>/../<triple>`, `-stdlib++-isystem` for the target's `__config_site` and shared `libc++` headers, `-idirafter <CFGDIR>/../mingw-w64/include`, `-rtlib=compiler-rt -unwindlib=libunwind -stdlib=libc++`, `-fuse-ld=lld` (the sysroot contains static libraries only) |
| macOS | on Linux and Windows hosts `-isysroot <CFGDIR>/../sdk/macos` (on macOS hosts Xcode's SDK); `-mmacos-version-min=13.0`, `-fuse-ld=lld`; `-stdlib++-isystem` for the target's `__config_site` and shared `libc++` headers, `-L<CFGDIR>/../<triple>/lib` (placing `libc++.a` ahead of the SDK's `libc++.tbd`), and `-B<CFGDIR>/../<triple>/lib` for `libc++.modules.json` ([macOS](macos.md)) |
| Windows (MSVC) | on Linux and macOS hosts `-Xmicrosoft-windows-sys-root <CFGDIR>/../sdk/windows` (`/winsysroot` in `clang-cl`); `@<triple>-sdk.cfg` (`@<triple>-clang-cl-sdk.cfg`), rewritten by `xclang sdk` to include the active SDK's version config; `-fuse-ld=lld`; object directives for `clang_rt.builtins-<arch>.lib` and the hybrid CRT (`--linker-option=/nodefaultlib:libucrt.lib`, `--dependent-lib=ucrt.lib`); `-D_STATIC_INLINE_UCRT_FUNCTIONS=0`; and `-stdlib++-isystem` (`/clang:-stdlib++-isystem` in `clang-cl`, silenced on C compiles by [patch 0011](../reference/patches.md)) for `libc++` ([Windows](windows.md#config-files-and-object-directives)) |

`<CFGDIR>` expands to `bin/`, so the toolchain works from any unpacked
directory without modification. Because `clang` loads the config file for the
host's default target as well, a native `clang++ main.cpp` on Linux compiles
against the bundled glibc 2.17 sysroot and links `libc++` statically.

Two additional config-file rules avoid surprises in `clang-cl` and Bazel:

- **`clang-cl` defaults to the host architecture's MSVC target.** When run
  without `--target`, `clang-cl` searches for `<default-target>-clang-cl.cfg`
  and `<default-target>.cfg` before switching to an MSVC triple.
  `toolchain/common.ts` writes the MSVC `clang-cl` config of `<arch>` to
  `<spelling>-clang-cl.cfg` (and `<spelling>-clang-cl-system.cfg`) for every
  target spelling, so a plain `clang-cl` builds for `<arch>-pc-windows-msvc`
  instead of reading the host target's GNU flags.
- **Bazel rewrites the config files with relative paths.** `clang` expands
  `<CFGDIR>` to an absolute path, which enters `.d` dependency files and
  breaks cross-machine action caching. The Bazel module writes copies of the
  config files under `cfg/` with paths relative to the execution root and
  passes `--no-default-config --config=<file>`
  ([no absolute paths](bazel-module.md#no-absolute-paths)).

### The Platform's C++ Library

Every `<spelling>.cfg` has a companion `<spelling>-system.cfg` (and
`<spelling>-clang-cl-system.cfg`). Passing any `-stdlib=` value other than
`libc++` (`-stdlib=platform` or `-stdlib=libstdc++`; in `clang-cl`,
`/clang:-stdlib=platform`) selects `<spelling>-system.cfg` in place of
`<spelling>.cfg` ([patch 0018](../reference/patches.md),
[cross-compiling](../guide/cross-compiling.md#the-platform-s-c-library)):

| target | options in `<spelling>-system.cfg` |
|---|---|
| Linux (glibc), Linux (musl), Windows (MinGW) | `-fuse-ld=lld` only; the C and C++ libraries come from the host, a distribution's cross packages, or `--sysroot` |
| macOS | the SDK (`-isysroot <CFGDIR>/../sdk/macos` on Linux and Windows hosts), `-mmacos-version-min=13.0`, `-fuse-ld=lld`, linking the SDK's `libc++.tbd` |
| Windows (MSVC) | the MSVC target config without `-stdlib++-isystem`, using Microsoft's STL from the fetched SDK or Visual Studio |

Switching config files is necessary because flags in `<spelling>.cfg` cannot
be undone later on the command line: `-stdlib++-isystem` adds `libc++` headers
regardless of `-stdlib=`, `-L<CFGDIR>/../<triple>/lib` on macOS puts
`libc++.a` before the SDK's `libc++.tbd`, and the bundled Linux and MinGW
sysroots do not carry `libstdc++`.

### Why Not Built-In Defaults

LLVM can compile defaults for the C++ library, compiler runtime, unwinder and
linker directly into the driver (`CLANG_DEFAULT_CXX_STDLIB`,
`CLANG_DEFAULT_RTLIB`, `CLANG_DEFAULT_UNWINDLIB`, `CLANG_DEFAULT_LINKER`), as
xclang 23.1.2.1 did. Those settings are compiled into `clangDriver`, which is
also part of `libclang`.

Tools built on `libclang` (such as clice) run `clangDriver` to compute
include paths from `compile_commands.json` entries for other compilers. With
defaults compiled into `clangDriver`, a `g++` command in a compilation
database received xclang's `libc++` include paths instead of `libstdc++`'s.

Keeping those `CLANG_DEFAULT_*` variables unset in
`toolchain/cmake/caches/clang.cmake` and placing the defaults in `bin/*.cfg`
separates the two: `bin/clang` reads `bin/<triple>.cfg`, while `clangDriver`
linked inside a `libclang` tool has no `bin/*.cfg` and behaves like upstream
`clang`.

### The Bare Compiler

Passing `--no-default-config` tells `clang` to ignore `bin/<triple>.cfg`.
`clang` then searches the host system's headers and libraries and invokes the
system linker, just as an unconfigured upstream build does
(`toolchain/sysroot.ts` and `toolchain/runtimes.ts` use `--no-default-config`
when building the sysroots and `libc++` themselves).

## One Program

`toolchain/cmake/caches/clang.cmake` sets `LLVM_TOOL_LLVM_DRIVER_BUILD=ON`,
which builds `clang`, `clang-scan-deps`, `lld` and most binary tools
(`llvm-ar`, `llvm-ranlib`, `llvm-lib`, `llvm-dlltool`, `llvm-nm`,
`llvm-objcopy`, `llvm-strip`, `llvm-install-name-tool`, `llvm-objdump`,
`llvm-readobj`, `llvm-rc`, `llvm-windres`, `llvm-symbolizer`, `dsymutil`,
`llvm-gsymutil`, `llvm-libtool-darwin`, `llvm-lipo`, ...) into one multicall
executable, `bin/llvm` (`bin/llvm.exe` on Windows).

Instead of each binary carrying a separate copy of the LLVM libraries, every
tool name in `bin/` is a symbolic link to `llvm` on Linux and macOS, or a
small launcher compiled from
[`toolchain/launcher/alias.c`](https://github.com/clice-io/xclang/blob/main/toolchain/launcher/alias.c)
on Windows that starts `llvm.exe <tool-name> <arguments>` inside a
kill-on-close job object ([the launchers](windows.md#the-launchers)). Together
with omitting glibc's `locale-archive`, linking with safe identical code
folding (`-Wl,--icf=safe -Wl,-O2` on Linux and Windows), and compressing all
host archives with `.tar.xz`, each host toolchain archive is about 100 MB
([releases](../reference/releases.md#assets)).

Linking the tools against a shared `libLLVM` (`LLVM_LINK_LLVM_DYLIB`) would
also share code, but was rejected for compile speed: calls across a shared
library boundary go through dynamic linker tables, and ThinLTO cannot inline
or optimize across it.

Five tools that LLVM's multicall driver build does not include are compiled as
standalone binaries in `bin/`: `llvm-profdata`, `llvm-cov`, `llvm-dwarfdump`,
`llvm-strings` and `FileCheck`.

### What `-###` Prints

Because `clang` is dispatched by the multicall `llvm` binary, `clang -###`
prints its `-cc1` command with `llvm` as the program and `"clang"` before
`"-cc1"`:

```text
"/path/xclang/bin/llvm" "clang" "-cc1" ...
```

Tools that parse `clang -###` output must scan for `"-cc1"` rather than
assuming `"-cc1"` is the first argument after the executable path.

## The Allocator

Every host's programs, `bin/llvm` and the others in `bin/`, allocate with
mimalloc 2.5.3 in place of the C library's `malloc`: its single object,
linked into each, built for the architecture's baseline as LLVM is
(`MI_NO_OPT_ARCH`: mimalloc 2 otherwise asks for ARMv8.1 of arm64).
`checkAllocator` in `toolchain/toolchain.ts` checks every program, and the
smoke tests that `clang` allocates with it (`MIMALLOC_VERBOSE`). How the
object takes the C library's place differs by host:

- **Linux (glibc)**: it defines `malloc`, `free` and the rest
  (`MI_OVERRIDE`), which the program exports, as glibc defines them too:
  glibc's own allocations (`strdup`, `getline`) are mimalloc's as well, as
  with `LD_PRELOAD`.
- **Linux (musl)**: the same, in a static program, and musl's internal
  `__libc_malloc` and `__libc_free` too, so that none of musl's allocator
  is linked ([the musl hosts](#the-musl-hosts)).
- **Windows (MinGW)**: mimalloc overrides nothing of UCRT's itself
  (mingw-w64's headers define `_DLL`, for which it leaves the C runtime
  alone), and LLVM's own way, `LLVM_INTEGRATED_CRT_ALLOC`, takes the MSVC
  runtime only.
  [`toolchain/mimalloc/ucrt.c`](https://github.com/clice-io/xclang/blob/main/toolchain/mimalloc/ucrt.c)
  defines every function of UCRT that allocates a block or takes one
  (`malloc`, `free`, `_strdup`, `_aligned_malloc` and the rest) on
  mimalloc's, each with the `__imp_` pointer that calls through `dllimport`
  declarations go through: no program imports any of them, and no block of
  UCRT's heap reaches mimalloc's `free`.
- **macOS**: it defines `malloc` and the rest for the program's own calls,
  and makes its malloc zone the default one, which the system's libraries
  allocate from.

`libclang` has no allocator of its own: a tool on it links the one it
chooses.

Measured on GitHub's runners with 23.1.5.3's compiler built again with
mimalloc, from the same source and profile, against 23.1.5.3 itself: the
median over five runners of each host of mimalloc's ratio (lower is
better). Compile times span the fmt, lua and `std` builds (`tests/bench`)
at `-fsyntax-only`, `-O0 -g` and `-O2`. The link is a small `libclang` tool
linked with ThinLTO and no cache, by `lld` run directly. The frontend is
`clang -fsyntax-only` over clang's Sema sources and abseil, its peak memory
the span of the files' median and largest:

| host | compile | link | link peak memory | frontend | frontend peak memory |
|---|---|---|---|---|---|
| Linux x64 | 0.89–1.05 | 0.94 | 0.85 | 0.90 | 1.05–1.12 |
| Linux arm64 | 0.80–0.92 | 0.91 | 0.69 | 0.82–0.83 | 1.05–1.10 |
| Windows x64 | 0.94–1.01 | 0.89 | 1.02 | 0.96–0.97 | 1.01–1.02 |
| Windows arm64 | 0.92–0.98 | 0.90 | 0.95 | 0.95–0.97 | 0.95–1.01 |
| macOS arm64 | 0.90–1.21 | 0.94 | 0.65 | 0.96–1.00 | 1.00–1.02 |
| macOS x64 | 0.91–1.02 | 0.79 | 0.73 | 0.96–0.99 | 1.00–1.01 |

On Linux x64 mimalloc starts a process about 2 ms later (0.5 ms on arm64),
preloaded as linked in, which lua's 34 small files show (1.05 at `-O0 -g`);
past that, a compile is faster. On Linux the frontend holds 5 to 12% more
memory at its peak, as on the musl hosts. On the virtual Macs one file's
time varies more than the two builds differ: the `std` build at `-O2`,
1.21 on macOS arm64 here, took 0.56 to 0.86 of 23.1.5.3's time in seven
interleaved rounds on each of three other runners.

## The musl Hosts

The `x86_64-unknown-linux-musl` and `aarch64-unknown-linux-musl` toolchains
are cross-compiled on Linux x64 for xclang's own
[musl targets](../guide/cross-compiling.md#musl-targets): `bin/llvm` and the
other programs are static, with no program interpreter and no dynamic
section, so they run on any Linux. They allocate with mimalloc as every host
does ([the allocator](#the-allocator)), and none of musl's allocator is
linked. Beyond that, their build differs from the glibc hosts' in one flag,
which `checkAllocator` in `toolchain/toolchain.ts` checks in every program:

- **8 MiB thread stacks** (`-Wl,-z,stack-size=8388608`): musl gives a thread
  128 KiB of stack, and LLVM sets a thread's stack size only on Apple
  systems and AIX. `lld` runs its parallel work and ThinLTO's backends on
  such threads. Linked without the flag, every ThinLTO link in the benchmark
  below crashed in `lld`.

Measured for 23.1.5.3 on GitHub's Linux x64 and arm64 runners against the
glibc hosts' toolchain of 23.1.5.2, on glibc's `malloc` then, built with the
same profile and compiling for the same target, median of three runners
(time relative to glibc, lower is faster; mimalloc 2.5.3 built for ARMv8.1
on arm64 there, the release's for the baseline). Compile times span the fmt, lua and `std`
builds (`tests/bench`); the link is a small `libclang` tool linked with
ThinLTO and no cache:

| allocator | compile, Linux x64 | compile, Linux arm64 | link, Linux x64 | link, Linux arm64 |
|---|---|---|---|---|
| mimalloc 2.5.3 | 0.82–0.96 | 0.70–0.84 | 0.99 | 0.92 |
| mimalloc 3.7.0 | 0.82–0.96 | 0.69–0.83 | 0.95 | 0.93 |
| musl's `malloc` (mallocng) | 0.84–1.22 | 0.83–1.24 | 1.43 | 2.68 |
| snmalloc 0.7.6 | 0.92–1.06 | 0.78–0.97 | 0.95 | 0.88 |
| jemalloc 5.4.0 | 0.76–1.05 | 0.79–0.99 | 0.95 | 0.89 |

With either mimalloc, the link's peak memory is 0.69 to 0.78 of glibc's. On
the frontend (`clang -fsyntax-only` over clang's Sema sources and abseil),
2.5.3 is as fast as 3.7.0, 0.89 to 0.90 of glibc's time on Linux x64 and 0.80
to 0.82 on arm64, with less memory: 1.03 to 1.16 times glibc's peak against
3.7.0's 1.11 to 1.24. 3.7.0 asks for transparent huge pages (`MADV_HUGEPAGE`)
and purges only whole 2 MiB pages, and its speed comes from them: without them
(`MIMALLOC_ALLOW_THP=0`) its peak memory is 0.98 to 1.11 times glibc's, and it
takes 0.97 to 1.03 of glibc's time. Most of the lead over glibc is the
allocator itself. In another run, the glibc hosts' toolchain with mimalloc
3.7.0 preloaded (`LD_PRELOAD`) took 0.88 to 0.89 of its own time on the fmt
and `std` builds on Linux x64 and 0.82 to 0.86 on arm64; the musl hosts' took
0.88 to 0.91 and 0.81 to 0.83. The static executable adds a faster start, as
it has none of the glibc build's 247,000 relocations: `clang --version` takes
4.2 ms on Linux x64 and 3.4 ms on arm64, against glibc's 8.5 and 7.9 ms, which
makes lua's 34 small files up to 20% faster still. The glibc hosts' profile
serves the musl hosts as it serves every host ([one profile for every
host](pgo.md#one-profile-for-every-host)).

The rest of musl is left as it is. In a `perf` profile of the fmt build,
musl's string functions take 3.18% of `clang`'s samples on Linux x64 and 1.61%
on arm64, glibc's 2.12% and 1.17%. On Linux x64 that offsets what the static
allocator saves (mimalloc 3.7.0: 1.63% of the samples, against 3.05%
preloaded), and links, which copy and compare much, take 4 to 10% longer than
the glibc build's with mimalloc. musl's `qsort` (smoothsort, which LLVM's
`array_pod_sort` calls) takes under 0.1%, and no locale or `ctype` function
reaches 0.05%. Neither `dlopen` nor DNS matters: no host's `clang` or `lld`
loads plugins (`LLVM_ENABLE_PLUGINS` and `CLANG_PLUGIN_SUPPORT` are off) or
reaches the network. One difference remains: a crash prints no stack trace on
the musl hosts, because LLVM walks the stack only with glibc.

## Plain Directories

Each target's sysroot (`<toolchain>/<triple>/`) is a plain directory containing
only what compiling and linking read: headers, startup files, C runtime
libraries, `libc++`, `libc++abi`, `libunwind` and the
[GCC stub archives](hermeticity.md#gcc-library-names), while `compiler-rt`
lives in `lib/clang/<major>/lib/`
([archive layout](../reference/layout.md)).

Headers that are identical across targets are stored once without symbolic
links (`shareHeaders` in `toolchain/common.ts`): `libc++/include/c++/v1` for
all targets, `libc++/include/<normalized-triple>/c++/v1` for each target's
`__config_site` (and `cxxabi.h` on non-MSVC targets), and `mingw-w64/include`
for both MinGW targets
([shared headers](../reference/layout.md#shared-headers)). `toolchain/package.ts`
verifies that Windows toolchain archives contain no symbolic links and that no
archive contains two paths differing only in case
([why glibc 2.17](hermeticity.md#why-glibc-2-17)).

Nothing in the sysroots or `compiler-rt` directory is specific to xclang's
build of `clang`. Any upstream `clang` of the same major version can
cross-compile against a target directory when given `--sysroot` and
`-resource-dir`.
