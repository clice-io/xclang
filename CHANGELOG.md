# Changelog

What changed for xclang's users in each release. Releases are tagged
`<llvm version>.<revision>`; every one of them has the same assets (the
toolchain, libclang and its ASan build, the option tables, the profile and
`SHA256SUMS`, see [Installing](docs/en/guide/quick-start.md)), and LLVM's source with
the [patches](docs/en/reference/patches.md) of its tag.

## Unreleased

## [23.1.8.2](https://github.com/clice-io/xclang/releases/tag/23.1.8.2) — 2026-12-27

The compiler and runtimes are 23.1.8.1's.

- **libclang: `clang-include-cleaner` public headers.** Every `libclang` archive
  (and its ASan build) now includes `include/clang-include-cleaner/`
  (`Analysis.h`, `IncludeSpeller.h`, `Record.h`, `Types.h`) alongside
  `libclangIncludeCleaner.a`, which was already built and exported for CMake
  and Bazel (`@libclang//:clangIncludeCleaner`)
  ([libclang](docs/en/features/libclang.md#what-the-archive-contains)).

## [23.1.8.1](https://github.com/clice-io/xclang/releases/tag/23.1.8.1) — 2026-12-23

Built by 23.1.7.1.

- **LLVM 23.1.8.** Among its fixes: `std::vector::insert_range` with a sized
  input range when not reallocating (llvm/llvm-project#229763) and deployment
  target availability for Apple targets (llvm/llvm-project#249040); clang
  profiling variable templates found through using-declarations by declaration
  (llvm/llvm-project#249391); and codegen and optimizer fixes in X86
  (llvm/llvm-project#238829, llvm/llvm-project#242973), AArch64
  (llvm/llvm-project#235446), SLPVectorizer (llvm/llvm-project#243246),
  InstCombine (llvm/llvm-project#202482), MachineSink
  (llvm/llvm-project#224812) and PrologEpilogInserter
  (llvm/llvm-project#214147).
- **Vendor SDKs: the version table of 12-23**: macOS SDK 27.3 replacing 27.2
  (Apple package 142-28105, which also replaces 26.5's package with the same
  SDK content), and the presets of GitHub's runner images now (Visual Studio
  2026 18.13.12503.80, Visual Studio 2022 17.14.37930.15).

## [23.1.7.1](https://github.com/clice-io/xclang/releases/tag/23.1.7.1) — 2026-12-06

Built by 23.1.6.2.

- **LLVM 23.1.7.** Among its fixes: disabling `AArch64CodeLayoutOpt` on
  Windows targets (llvm/llvm-project#225974); X86 SEH unwind v3 epilog
  `SEH_Push2Regs` order (llvm/llvm-project#237829); register-spiller bugs in
  `InlineSpiller` (llvm/llvm-project#237148, llvm/llvm-project#243055);
  miscompiles in the X86 backend (llvm/llvm-project#244835), InstCombine's
  select-of-zero fold (llvm/llvm-project#245874) and VPlan vectorization
  (llvm/llvm-project#233141); and `llvm::erase` / `llvm::erase_if` computing
  `end()` after removal (llvm/llvm-project#243189).
- **Patches: 0002 and 0003 dropped.** Both code-completion patches
  (`0002-completion-unresolved-member-base` and
  `0003-completion-context-base-expr`) were replaced by **0021**'s
  `CodeCompletionHook` (clice switched in clice#1191).
- **Vendor SDKs: the version table of 12-06**: Windows SDK 10.0.28000.3231,
  and the presets of GitHub's runner images now.

## [23.1.6.2](https://github.com/clice-io/xclang/releases/tag/23.1.6.2) — 2026-12-01

Built by 23.1.6.1.

- **libclang: a hook into code completion.** A code-completion consumer can
  give Sema a `CodeCompletionHook` (`CodeCompleteConsumer::getHook()`), whose
  member function for each of Sema's code-completion entry points runs first
  and can produce the results in Sema's place. It also gets the overloads of
  an argument before Sema merges their parameter types into the expected
  type, which is none when they differ, and the `{` of a designated
  initializer. clice completes through it. Patches: **0021** added.
- **CMake 4.5: `import std` is CMake's own.** CMake 4.5 builds `std` and
  `std.compat` for every C++20 target that scans for modules, and with
  `xclang::std` beside it, macOS builds failed on two `std` modules and MSVC
  targets on a `modules.json` CMake could not find. With CMake 4.5 and later,
  `find_package(xclang)` gives CMake xclang's module manifest for the build's
  target, and `xclang::std` and `xclang_add_std()` build no module of their
  own; a macOS build for the other architecture gets its `std` for that
  architecture, which CMake 4.5.1 builds for the host's.

## [23.1.6.1](https://github.com/clice-io/xclang/releases/tag/23.1.6.1) — 2026-11-29

Built by 23.1.5.3.

- **LLVM 23.1.6.** Among its fixes: miscompiles in the loop vectorizer
  (llvm/llvm-project#229927, llvm/llvm-project#237409,
  llvm/llvm-project#230676), the inference of which arguments a function
  captures (llvm/llvm-project#231536), stack coloring
  (llvm/llvm-project#237412), the selection DAG (llvm/llvm-project#235279)
  and x86's APX instructions (llvm/llvm-project#233873); how arm64 MSVC
  targets pass a class whose template constructor is deleted
  (llvm/llvm-project#237634); loop simplification, whose output depended on
  where the compiler's memory lay (llvm/llvm-project#231155); a crash of
  `ld.lld` on a merged section's symbol past its end
  (llvm/llvm-project#240732); and libc++'s detection of a program's own
  `operator new` on macOS, which recent Mach-O linkers defeated
  (llvm/llvm-project#240482). Patches: **0014** dropped, LLVM 23.1.6 has its
  fix (llvm/llvm-project#222099): COFF objects for MinGW targets still have
  no timestamp.
- **C++20 modules: an exported alias template deduces its arguments after an
  import.** An importer that includes the header of the class template that
  a module's exported alias template names, and deduces through the alias
  (`Err(42)` for `template <class T> using Err = Box<T>;`), was told the
  deduction was ambiguous between the same guide twice. Patches: **0020**
  added, llvm/llvm-project#246565 (on LLVM's main for 24) for
  llvm/llvm-project#245967.
- **Every host's `clang` and `lld` allocate with mimalloc 2.5.3**, as the
  musl hosts' did. Against 23.1.5.3, compiles are about a tenth faster on
  Linux (up to a fifth on arm64) and a few percent on Windows and macOS,
  and ThinLTO links 6 to 21% faster, with 5 to 35% less peak memory but on
  Windows x64. On Linux the frontend holds 5 to 12% more memory at its
  peak, and on x64 a process starts 2 ms later
  ([the allocator](docs/en/design/toolchain.md#the-allocator)).
- **Vendor SDKs: the version table of 11-30**: the presets of GitHub's
  runner images now (the Windows images have Visual Studio 2026
  18.12.12412.261).

## [23.1.5.3](https://github.com/clice-io/xclang/releases/tag/23.1.5.3) — 2026-11-22

Built by 23.1.5.2.

- **musl hosts: `x86_64-unknown-linux-musl` and
  `aarch64-unknown-linux-musl`.** A toolchain, `xclang` command included,
  and a libclang for Linux without glibc (Alpine, Void's musl flavour):
  static programs that run on any Linux, with mimalloc in place of musl's
  `malloc` and 8 MiB thread stacks, compiling in 4 to 31% less time than
  the glibc hosts' toolchain
  ([the musl hosts](docs/en/design/toolchain.md#the-musl-hosts)). Their
  `clang` builds for the musl target by default. On a musl machine
  (`ldd --version`, as rustup tells) the Bazel module and the CMake package
  take them, `@libclang` included. There is no ASan libclang for them
  (musl has no ASan) and no conda package.
- **`-stdlib=platform` finds Alpine's libstdc++** for the musl targets,
  whose target headers are under `<arch>-alpine-linux-musl`. Patches:
  **0018** updated.
- **Vendor SDKs: the version table of 11-22**: the presets of GitHub's
  runner images now (`windows-2022` takes Windows SDK 10.0.26100.9457; the
  Windows images have Visual Studio 2026 18.12 and 2022 17.14.37906).

## [23.1.5.2](https://github.com/clice-io/xclang/releases/tag/23.1.5.2) — 2026-11-13

Built by 23.1.5.1.

- **MSVC targets: a type thrown in a C++20 module or a PCH keeps its copy
  constructor.** The catchable types that an importer emits for a throw
  of the module named none, so `std::current_exception` and
  `std::exception_ptr` copied the object bit by bit, and a
  `std::runtime_error` freed its message twice; `import std;` was enough
  (xclang#27). Patches: **0019** added, llvm/llvm-project#114075 with the
  fixes of its review; the BMI is the same bytes on every build.
- **`llvm_unreachable` traps**, in clang, lld, the tools, libclang and its
  ASan build, and in code built against libclang's headers: LLVM reaching
  a path it holds unreachable stops there, where the optimizer turned it
  into an endless loop or a run into unrelated code
  (`LLVM_UNREACHABLE_OPTIMIZE=OFF`).
- **The x64 MinGW ASan DLL holds no link time**:
  `libclang_rt.asan_dynamic.dll` is the same bytes on a rebuild, as
  everything else built for Windows; it held the time of its link since
  23.1.3.4.
- **Vendor SDKs: the version table of 11-13**: MSVC 14.53, Windows SDK
  10.0.26100.9457 and 10.0.28000.2957, and the presets of GitHub's runner
  images now (`windows-latest` takes MSVC 14.52 and SDK 10.0.26100.9457;
  `windows-11-arm` is the Visual Studio 2026 image).

## [23.1.5.1](https://github.com/clice-io/xclang/releases/tag/23.1.5.1) — 2026-11-12

Built by 23.1.3.6.

- **LLVM 23.1.5**, with 23.1.4's fixes. Among them: miscompiles in
  InstCombine (llvm/llvm-project#231537), the loop vectorizer
  (llvm/llvm-project#229929), loop unrolling (llvm/llvm-project#234202)
  and x86's shifts of 128-bit vector elements (llvm/llvm-project#228840);
  valid C++20 concepts that clang 23 rejected (llvm/llvm-project#236286,
  llvm/llvm-project#236425); lld's `.eh_frame_hdr` computed from stale
  addresses (llvm/llvm-project#232189); and llvm-objcopy's COFF
  `--strip-unneeded`, which dropped the symbols of COMDAT sections, so
  that lld dropped the sections (llvm/llvm-project#228783).
- **The macOS SDK of `macos-latest` fetches again.** Apple withdrew the
  Command Line Tools package that the version table pinned for SDK 26.5
  and 27.0, and its CDN answers 403 for it, at first only where an edge no
  longer keeps a copy. The table has the package Apple put in its place,
  and SDK 27.2 for 27; Xcode 27's preset, whose SDK 27.0 Apple no longer
  serves, is gone ([vendor SDKs](docs/en/guide/cross-compiling.md#vendor-sdks)).
- **macOS SDKs outlast Apple's withdrawals.** The version table pins each
  macOS SDK package by the content of its SDK too. When Apple withdraws
  the package (its CDN answers 403), `xclang sdk fetch` and the Bazel
  module find the same SDK in a package Apple's catalogs list now, checked
  by that content; a version no package carries any more fails, naming the
  versions they carry. `--version latest` (`version = "latest"` in Bazel)
  takes the newest SDK the catalogs list, which is not reproducible
  ([vendor SDKs](docs/en/design/macos.md#packages-apple-withdraws-and-content-digests)).
- **Bazel: the module works with rules_cc 0.2.28**, and any rules_cc from
  0.2.25 on. It patched the unix toolchain config of the build's rules_cc,
  which failed to fetch with 0.2.28 (`CONTENT_DOES_NOT_MATCH_TARGET`), and
  every build with it stopped; the module now carries its own copy of that
  file, rules_cc 0.2.28's with xclang's changes
  ([rules_cc's config, copied](docs/en/design/bazel-module.md#rules-cc-s-config-copied)).

## [23.1.3.6](https://github.com/clice-io/xclang/releases/tag/23.1.3.6) — 2026-10-29

The compiler and runtimes are 23.1.3.4's.

- **Bazel: `@libclang` for the MinGW targets links `oleaut32` again**,
  which `LLVMWindowsDriver`, the lookup of Visual Studio by clang's
  driver, needs: since 23.1.2.10, a program on it failed to link with
  `undefined symbol: __declspec(dllimport) SysFreeString`. LLVM's build
  relies on the Windows libraries that CMake links into every program,
  which its CMake export leaves out; `@libclang`'s libraries now link them
  too, as a CMake consumer's link does
  ([libclang](docs/en/features/libclang.md#bazel)).

## [23.1.3.5](https://github.com/clice-io/xclang/releases/tag/23.1.3.5) — 2026-10-26

The compiler and runtimes are 23.1.3.4's.

- **Bazel: macOS programs and libraries link no Objective-C runtime**
  unless they use it. rules_cc's `-fobjc-link-runtime` linked Foundation
  and libobjc into every one, and so loaded the runtime, with its checks
  of `fork`, into a program or a preloaded library that has no
  Objective-C. A library that uses CoreFoundation names it, as abseil's
  time zone code does; the `macos_default_link_flags` feature turns the
  flag back on ([Bazel](docs/en/integrations/bazel.md#build-for-msvc-and-for-macos-anywhere)).

## [23.1.3.4](https://github.com/clice-io/xclang/releases/tag/23.1.3.4) — 2026-10-24

Built by 23.1.2.12.

- **Sanitizers for the MinGW targets**: UBSan for both, and for x64 ASan
  with libc++'s ASan build, so that `std::string` and `std::vector` are
  checked and no container overflow is reported that is not there.
  ASan's runtime is a DLL, `libclang_rt.asan_dynamic.dll`, which the x64
  Windows toolchain also has in `bin/`, where a conda or pixi environment
  finds it, as it has the x64 MSVC target's,
  `clang_rt.asan_dynamic-x86_64.dll`, now. CMake's `XCLANG_SANITIZER` and
  Bazel's `--features=asan` and `ubsan` take them; in Bazel, ASan's DLL
  is beside every program of the x64 MinGW and MSVC targets, so `bazel
  run` and `bazel test` start them.
  A sanitizer whose runtime the target has not (TSan for MinGW, ASan for
  arm64 MinGW and musl) stops CMake's configure and Bazel's analysis,
  saying so, rather than failing in the link
  ([sanitizers](docs/en/features/sanitizers.md#mingw-targets)).

## [23.1.3.3](https://github.com/clice-io/xclang/releases/tag/23.1.3.3) — 2026-10-15

The compiler and runtimes are 23.1.3.1's.

- **The `latest` branch names the newest release again**, for CMake's
  FetchContent (`GIT_TAG latest`). It stayed at 23.1.3.1, as 23.1.3.2's
  tag does not descend from 23.1.3.1's, and moving it there would have
  broken FetchContent's update of every checkout of it. Each release's
  tag now merges `latest`, so that `latest` moves forward to it.

## [23.1.3.2](https://github.com/clice-io/xclang/releases/tag/23.1.3.2) — 2026-10-14

The compiler and runtimes are 23.1.3.1's.

- **`bin/xclang` is the same bytes wherever and whenever it is built.**
  The Windows hosts' `xclang.exe` held the time of its link, and the macOS
  hosts' `xclang` a UUID hashed over the name of a temporary directory, so
  two builds of a revision differed there; the crates' paths in its panic
  messages are `/cargo/registry/src/...`, not the builder's
  `$CARGO_HOME`. Each release builds it twice, on two machines, and
  checks that both are the same bytes, and a rebuild of a run must give
  `bin/xclang` again too
  ([reproducible builds](docs/en/reference/releases.md#reproducible-builds)).

## [23.1.3.1](https://github.com/clice-io/xclang/releases/tag/23.1.3.1) — 2026-10-13

Built by 23.1.2.12.

- **LLVM 23.1.3.** Among its fixes: an InstCombine miscompile
  (llvm/llvm-project#226783), AArch64 and DAGCombiner codegen, Windows
  arm64 `sret` in GlobalISel and FastISel, x86 SEH frames
  (llvm/llvm-project#225445), lld dropping RELR relocations of late GOT
  entries (llvm/llvm-project#211911), C++20 modules' ADL of friends
  (llvm/llvm-project#219094) and a use-after-free in llvm-objcopy's Mach-O
  strip (llvm/llvm-project#228607).
- Patches: **0006** and **0009** dropped: LLVM 23.1.3 has both,
  llvm/llvm-project#226791 and llvm/llvm-project#222721.
- **`arm64` spellings of every arm64 target**: `--target=arm64-linux-gnu`,
  `arm64-linux-musl`, `arm64-w64-mingw32`, `arm64-pc-windows-msvc` and the
  like, Apple's and Microsoft's name of the architecture, read the
  target's config file and link with its compiler-rt, as the macOS
  targets' always did. They read none before, and took the host's headers
  and libraries, without a word.
- Patches: **0013** extended to `arm64`: the Linux and MinGW targets'
  `arm64` spellings find compiler-rt under `aarch64`.
- `share/licenses` has the notices of the third-party code that LLVM
  keeps only in its sources' comments, cut from them into
  `llvm-project/<file>.license`: xxHash (BSD-2-Clause) and Unicode's UTF
  conversions and character names (Unicode-DFS-2015, Unicode-DFS-2016),
  which every program and libclang link, OpenBSD's `strlcpy` of the regex
  engine (ISC), and the Visual Studio Setup API's declarations (MIT). The
  SBOM's `llvm-project` declares their licenses, and BSD-3-Clause, the
  regex engine's other one.
- A rebuild of a revision with its profile gives the same archives again,
  the Windows hosts' `llvm.exe` too, which the bootstrap's lld-link links:
  23.1.2.12, the bootstrap now, has patch 0017
  ([reproducible builds](docs/en/reference/releases.md#reproducible-builds)).

## [23.1.2.12](https://github.com/clice-io/xclang/releases/tag/23.1.2.12) — 2026-10-12

The compiler and runtimes are 23.1.2.11's.

- **Bazel: what the module cannot build stops the build at once**, saying
  why: `--@xclang//runtimes:source` and the flags beside it for the MSVC
  targets, which built against the prebuilt libc++ instead; those flags
  without `--@xclang//runtimes:source`, which did nothing; and
  `--features=msan` without the runtimes from source, or for a target
  other than glibc's, which failed in the link.
- The CMake package's `XCLANG_SANITIZER=memory` stops the configure for a
  target other than glibc's, instead of failing in the runtimes' build;
  and `XCLANG_RUNTIMES=source` works with the toolchain file of a checkout
  of xclang (`XCLANG_ROOT`) too, and with `XCLANG_SANITIZER=address` or
  `thread` on a macOS host, where the runtimes' configure stopped.
- `xclang_debug_symbols` (CMake) makes a macOS target's dSYM with
  dsymutil's classic DWARF linker, whose DWARF 5 line tables Apple's
  `atos` reads (the parallel one's crash it), and with the names of the
  functions identical code folding merged, as the Bazel module does.
- A `git_override` of a release's tag, or of `main`, downloads that
  release's archives, the latest's for `main`: `packages/bazel` names it.
  Tag 23.1.2.11's names 23.1.2.8, whose archives lack what its rules use
  for the musl targets, the runtimes from source and the platform's C++
  library.
- **The MSVC targets no longer see libc++abi's `<cxxabi.h>`**, which
  their libc++, on vcruntime's ABI, has no library for: code that uses
  `abi::__cxa_demangle` where the header is (Boost's `core::demangle`,
  fmt) compiled and failed to link. libc++abi's headers are each other
  target's own now (`libc++/include/<target>/c++/v1`).
- **CMake**: the download of `xclang.cmake` checks the server's
  certificate, which CMake before 3.31 does not by default, and
  `SHA256SUMS` came the same way. `XCLANG_STDLIB=platform` takes effect
  with a `CMAKE_CXX_FLAGS` given and on a re-configure. The toolchain file
  works for projects of an old `cmake_minimum_required`, or none, which
  stopped in it. A build directory refuses another `XCLANG_TARGET`, which
  CMake applied half of, and another xclang release asks for a new build
  directory or `cmake --fresh`, before downloading it, instead of naming a
  foreign toolchain file. `CMAKE_FIND_ROOT_PATH` given for the MSVC and
  macOS targets is kept. `xclang_debug_symbols` links with Apple's linker
  (`-fuse-ld=ld`) again. With the runtimes from source,
  `XCLANG_SANITIZER=undefined,address` builds libc++ with its ASan
  annotations and `address,leak` builds at all,
  `XCLANG_RUNTIMES_EXCEPTIONS` and `XCLANG_RUNTIMES_RTTI` take any of
  CMake's false values, not only `OFF`, and relative paths name one
  variant.
- **Bazel**: `--@xclang//bazel:stdlib=platform` and the flags of
  `//runtimes` are the target's build's, not the tools' it runs: a C++
  tool built from source failed to build for an MSVC or macOS target with
  the platform's library, and to link with
  `--@xclang//runtimes:exceptions=false`. With the runtimes from source, C
  compiles get no C++ include options, which `-Werror` failed on. A macOS
  target on a Mac links against the Xcode SDK its compiles use.
- **`xclang cargo`** leaves `build.rustflags` of the cargo config in
  effect for the MSVC targets, whose `CARGO_TARGET_<T>_RUSTFLAGS` shut
  them out; reads `--config <file>` and cargo's `[env]` (`XCLANG_STDLIB`
  there reached only the linker); and links `-lgcc_eh` (Rust's std with
  `+crt-static` on Linux) with libunwind.
- **`xclang sdk fetch`** of a Windows SDK there already keeps the
  architectures it had, and an SDK fetched again stays usable until the
  new one is whole: a failed unpack left the MSVC targets without their
  config files. On Linux and macOS, the arm64 MSVC target links libraries
  named in mixed case (`Kernel32.lib`), which only x64 found.
  `xclang target list` says that no release publishes target archives
  yet, instead of an HTTP error.
- Docs: Bazel tries toolchains in the order of the `bazel_dep`s (rules_cc's
  and apple_support's detection off), `supports_dynamic_linker` is for the
  Linux targets, and a distribution's mingw-w64 is a sysroot of links, as
  `--sysroot=/usr` added the Linux machine's headers.

## [23.1.2.11](https://github.com/clice-io/xclang/releases/tag/23.1.2.11) — 2026-10-11

Built by 23.1.2.6.

- **Breaking: the switches to Microsoft's STL are renamed**, with no
  alias. The CMake package's `XCLANG_MSVC_STL=ON` is now
  `-DXCLANG_STDLIB=platform`, and the Bazel module's `--features=msvc_stl`
  is now `--@xclang//bazel:stdlib=platform`; the old names do nothing.
  `-stdlib=platform` on the command line (clang-cl:
  `/clang:-stdlib=platform`) means what it did for the MSVC targets, and
  now for every target (below).
- **`xclang cargo`**: cargo for xclang's targets with no cargo config, as
  cargo-zigbuild does it with zig. `xclang cargo build --target <Rust
  target>`, and `run`, `test` and cargo's other commands, set up each
  target's linker (`xclang` itself, which runs clang or lld-link with what
  the target needs: libunwind on Linux, xclang's musl, the hybrid CRT for
  MSVC), the C and C++ compilers of the `cc` crate, a CMake toolchain file
  for the `cmake` crate and header directories for bindgen, and leave a
  user's cargo config and `RUSTFLAGS` in effect. A target's missing
  standard library is added with rustup, a missing vendor SDK named
  ([Rust and Cargo](docs/en/integrations/cargo.md)).
- **The C++ runtimes built from source**, for what the prebuilt ones are
  not: MemorySanitizer, libc++'s hardening modes, its ABI version 2,
  bounded iterators or an inline namespace of one's own, no exceptions or
  RTTI, LTO with the program. Every toolchain carries the runtimes' sources
  once, patched, in `libc++/src` (35 MB unpacked, 2.3 MB of each
  archive). The CMake toolchain file builds them at the first configure
  with `-DXCLANG_RUNTIMES=source` and the `XCLANG_LIBCXX_*` and
  `XCLANG_RUNTIMES_*` options, as xclang's own build does, and builds the
  whole project against them, `xclang::std` included; `XCLANG_SANITIZER`
  gives a build its sanitizers and runtimes that suit them, the prebuilt
  ASan libc++ too. The Bazel module compiles them as cached actions with
  `--@xclang//runtimes:source` and the flags beside it, instrumented by the
  sanitizer features, `--features=msan` among them. Not yet for the MSVC
  targets ([runtimes from source](docs/en/features/runtimes-from-source.md)).

- **The system's C++ library on every target**: `-stdlib=platform`
  (clang-cl: `/clang:-stdlib=platform`) builds with the platform's C++
  library in place of xclang's libc++, for C++ interfaces to libraries
  built with it: GCC's libstdc++ and the machine's glibc on Linux (or a
  distribution's cross packages, or `--sysroot`), the SDK's
  `libc++.1.dylib` for macOS, Microsoft's STL for the MSVC targets (as
  before), and for musl and MinGW the libstdc++ of a `--sysroot`. Each
  target has a second config file, `<triple>-system.cfg`, which the option
  selects; it keeps the SDK, lld and the C runtime
  ([the system's C++ library](docs/en/guide/cross-compiling.md#the-platform-s-c-library)).
  The integrations follow, with one name: the CMake package's
  `-DXCLANG_STDLIB=platform`, the Bazel module's
  `--@xclang//bazel:stdlib=platform` for the MSVC and macOS targets, and
  `XCLANG_STDLIB=platform xclang cargo`. The runtimes built from source are
  libc++: with `XCLANG_RUNTIMES=source` (`--@xclang//runtimes:source`) the
  platform's library is refused, with a message.
- **0018** added: a `-stdlib=` of another library than libc++ selects the
  target's `<triple>-system.cfg`. **0015** dropped: 0018 replaces its
  `-stdlib=platform` for the MSVC targets.
- The xclang command's sources are in `xclang/`, after the command, no
  longer in `cli/`.

## [23.1.2.10](https://github.com/clice-io/xclang/releases/tag/23.1.2.10) — 2026-10-09

Built by 23.1.2.6.

- **libc++ is the C++ library of the MSVC targets**, as of every other
  target, `import std` included; until 23.1.2.9 it was Microsoft's STL.
  This breaks code that passes C++ types to or from libraries built with
  MSVC (or with the STL), whose ABI is the STL's: `-stdlib=platform`
  (clang-cl: `/clang:-stdlib=platform`, CMake: `-DXCLANG_MSVC_STL=ON`)
  selects the STL again. C interfaces are not affected. libc++ is static,
  on Microsoft's vcruntime (exceptions, RTTI) and UCRT, with the hybrid CRT
  as before: a program still loads only Windows' DLLs. One build serves
  every C runtime (`/MT`, `/MD`, `/MTd`, `/MDd`); for x64 there is its ASan
  build too. clang's default standard for MSVC targets stays C++14, where
  libc++ has none of the C++17 library the STL offers early
  (`std::is_integral_v`): build with `-std=c++17` or later
  ([MSVC targets](docs/en/guide/cross-compiling.md#msvc-targets),
  [Windows](docs/en/guide/cross-compiling.md#msvc-targets)).
- **0015** added: clang's MSVC toolchain takes `-stdlib=libc++` (libc++
  installed with the compiler, or the directories of `-stdlib++-isystem`)
  and `-stdlib=platform` (Microsoft's STL). **0016** added: libc++ on
  vcruntime no longer defines `std::nothrow`, which the C runtime does,
  and has `std::set_new_handler` and `std::get_new_handler`. **0011**
  added: a config file's `/clang:` options are not reported unused by
  clang-cl ([patches](docs/en/reference/patches.md)).
- The MSVC targets' config files define `_STATIC_INLINE_UCRT_FUNCTIONS=0`,
  MSVC 19.50's default: UCRT's inline functions (`ctime`, ...) have
  external linkage, which a module needs to export them.
- **musl targets**, `x86_64-unknown-linux-musl` and
  `aarch64-unknown-linux-musl`, in every toolchain archive: static programs
  with no program interpreter and no shared library, which take nothing
  from the system they run on
  ([musl targets](docs/en/guide/cross-compiling.md#musl-targets)). musl 1.2.6
  with the patches of its security advisories and Linux 6.18's UAPI
  headers, built by xclang; libc++, libc++abi, libunwind, compiler-rt and
  `import std` as for the other Linux targets; of the sanitizers UBSan, as
  the others need dynamic linking. `-static` by default, `-static-pie` on
  request. The CMake package (`XCLANG_TARGET`), the Bazel module
  (`@xclang//platforms:<arch>-unknown-linux-musl`,
  `@xclang//platforms/libc:musl`) and cargo
  ([Rust's musl targets](docs/en/integrations/cargo.md#static-programs-with-musl))
  build them. They add 0.6 to 2.1 MB to an archive, and 42 MB unpacked.
  `xclang target list` names them as built in.
- **Bazel: the MSVC targets, and the macOS targets from Linux and
  Windows hosts.** The root module accepts the vendor's license with a
  tag of the extension, `xclang.windows_sdk(accept_license = True)` and
  `xclang.macos_sdk(accept_license = True)`, and the module fetches the
  SDK when a build first needs it: Bazel downloads the vendor's packages
  into its repository cache, and the toolchain's `xclang` command unpacks
  them into the output base, nowhere else. The platforms
  `@xclang//platforms:x86_64-pc-windows-msvc` and `aarch64-pc-windows-msvc`
  have the C library `@xclang//platforms/libc:msvc`, which their
  toolchains ask for: a Windows platform without it stays MinGW's. Their
  features: `generate_pdb_file` (on with `-c dbg`; the PDB names its
  sources relative to the execution root), `dynamic_link_msvcrt`,
  `debug_msvcrt` and `msvc_stl`, Microsoft's STL for the whole build,
  which `@xclang//bazel:std` follows, and the sanitizers `ubsan` and, for
  x64, `asan`, with the ASan libc++; `xclang_debug_symbols` gives their
  PDB. The macOS targets make their dSYM on every host
  ([Bazel](docs/en/integrations/bazel.md#build-for-msvc-and-for-macos-anywhere)).
- `xclang sdk packages macos|windows [--json]`: what `xclang sdk fetch`
  downloads, for a build system that downloads it itself and has fetch
  take it from `--cache`
  ([the xclang command](docs/en/reference/xclang-command.md#vendor-sdks)).
- The repository's layout: what builds the toolchain is under
  `toolchain/` (its scripts, the CMake caches, the config files'
  templates, the PGO training, the Windows launcher, license texts), the
  scripts of the Bazel module and the conda packages are beside them in
  `packages/`, and the xclang command's build script is in `cli/`. What a
  project takes from the repository has not moved: `packages/bazel` for
  `git_override`, `packages/cmake` for FetchContent.
- Patches: **0010** added, crash stack traces on arm64 Windows go past
  the frames of system DLLs, which sign their return addresses: a crash in
  a `qsort` comparator shows the code that sorted, `sys::PrintStackTrace`
  in a signal handler reaches the crash, and a trace ends at
  `ntdll!RtlUserThreadStart`, in clang, lld and tools on libclang
  (llvm/llvm-project#229371).
- macOS: a crash trace of the toolchain's clang or lld no longer names its
  frames after unrelated functions. `llvm` kept 632 weak definitions,
  which a macOS program exports and strip leaves, and `llvm-symbolizer`
  and `dladdr` named each frame after the nearest of them; now it exports
  nothing and keeps no symbols, and its frames are addresses, as on Linux
  and Windows. LLVM's `__crashreporter_info__` is gone with them: macOS
  crash reports of clang and lld no longer carry its "Application Specific
  Information".
- Bazel: an optimized macOS program exports nothing
  (`-Wl,-no_exported_symbols`, the `no_exported_symbols` feature, on by
  default). A C++ program exported its weak definitions, which
  `--strip-all` leaves for dyld, and a crash log named its frames after
  them. A program whose plugins bind to its symbols turns the feature off
  ([strip](docs/en/features/debugging.md#strip)).
- Bazel: a C++20 module interface's file embeds its sources
  (`-Xclang -fmodules-embed-all-files`, the `modules_embed_all_files`
  feature, on by default). An importer compiled with `-g` reads them, and
  in the sandbox it had the module file but not the source: at `-c opt -g`
  a primary interface importing its partition stopped at "cannot open
  file".
- Patches: **0012** added, clang links MSVC targets with xclang's
  compiler-rt ahead of Visual Studio's own `clang_rt.*.lib`: on a Windows
  host without a fetched SDK, `__int128` division, UBSan and libFuzzer
  link. **0013** added, the `pc` spellings of the Linux and MinGW targets
  (`--target=x86_64-pc-linux-gnu`, GCC's, and `x86_64-pc-windows-gnu`),
  which read config files of their own, find compiler-rt and link.
- Patches: **0014** added, COFF objects for MinGW targets have no compile
  time in their header again: since LLVM 23 clang wrote it for every
  target, so the same source gave another object on every compile
  (llvm/llvm-project#222099, upstream's fix). MSVC targets keep it, as
  `link.exe /INCREMENTAL` wants; `/Brepro` drops it there.
- `clang --version` and LLVM's `VCSRevision.h` name LLVM's release commit
  (`https://github.com/llvm/llvm-project 85ac5602…`), not the commit of
  xclang's checkout, and a rebuild of a revision with its profile gives the
  same archives again, but for the Windows hosts' `llvm.exe`
  ([reproducible builds](docs/en/reference/releases.md#reproducible-builds)):
  the runtimes for Windows carry no compile or link time.
- Patches: **0017** added, lld-link lays out a program the same way on
  every link: with a call graph profile (PGO), local functions of the same
  name in several objects, such as `static` ones, went where a walk in
  the order of memory addresses put them, so the same objects linked to
  another program now and then (clice's `clice.exe`: three layouts in six
  links).

## [23.1.2.9](https://github.com/clice-io/xclang/releases/tag/23.1.2.9) — 2026-10-06

The compiler and runtimes are 23.1.2.7's.

- The newest release without naming it: `xclang = "*"` in a pixi
  workspace, the toolchain and libclang from `releases/latest` (whose
  `SHA256SUMS` names the version), and `GIT_TAG latest` for CMake's
  FetchContent, a branch at the tag of the newest release
  ([installing](docs/en/guide/quick-start.md), [versions](docs/en/reference/releases.md#versions)).
  The docs and `examples/` use these; a release's version keeps it. The
  Bazel module's version stays the oldest release a project takes.
- MSVC targets without a fetched SDK: the config files load, where every
  compile for `*-pc-windows-msvc` stopped at loading them, also one that
  needs no SDK (`-ffreestanding`, a tool's queries of the compiler). On
  Windows, clang and clang-cl then find Visual Studio as upstream clang
  does, and so does the CMake package; on Linux and macOS a compile stops
  at the first header of Microsoft's it includes. They read the SDK in use
  through `bin/<target>-sdk.cfg`, which `xclang sdk fetch`, `use` and
  `remove` write, for the architectures it has.
- Bazel on Linux and macOS: a library's objects are linked as they are,
  between `--start-lib` and `--end-lib`, not from its archive. On macOS,
  objects of one name in a library (a module's `foo.cppm` and `foo.cpp`,
  or `a/foo.cpp` and `b/foo.cpp`) had the DWARF of only one of them in the
  dSYM: dsymutil tells archive members apart by name and time, and
  Bazel's times are 0.

## [23.1.2.8](https://github.com/clice-io/xclang/releases/tag/23.1.2.8) — 2026-10-06

The compiler and runtimes are 23.1.2.7's.

- Bazel on macOS: a C++20 module unit and its dependency scan get the
  `defines` of the libraries it depends on, as on Linux and Windows. They
  got none: rules_cc leaves macOS the legacy defines feature, which does
  not cover the module actions.

## [23.1.2.7](https://github.com/clice-io/xclang/releases/tag/23.1.2.7) — 2026-10-06

Built by 23.1.2.6.

- **Documentation** at [docs.clice.io/xclang](https://docs.clice.io/xclang),
  from [docs/en](docs/en): a guide (what xclang is and when not to use it,
  why it is built the way it is, a quick start, installing, cross-compiling,
  comparisons, FAQ), the integrations, the features, a reference and the
  design, with how each claim is tested.
- [`examples/`](examples): the projects the docs show (a pixi quick start,
  CMake, CMake with FetchContent, Bazel, Meson, Make, and one per feature:
  C++20 modules, sanitizers, debug symbols, libclang with the ThinLTO cache,
  cargo), built as written on a machine of every host from the published
  release's channels by examples.yml. The programs built for another
  target run on a runner of that target. tests/docs.ts checks that the
  docs show those files and the commands examples.yml runs, and that their
  links reach pages and headings.
- **The `xclang` command** in every toolchain archive, `bin/xclang`
  (`xclang.exe`): `xclang sdk fetch windows --accept-license` and
  `xclang sdk fetch macos --accept-license` fetch Microsoft's and Apple's
  SDKs into the toolchain's `sdk/`, which the MSVC targets and the macOS
  targets from Linux and Windows hosts build against; `xclang sdk list`,
  `use` and `remove` manage them
  ([the xclang command](docs/en/reference/xclang-command.md)). It loads
  nothing but its OS's libraries (glibc 2.17 at most on Linux).
- **MSVC targets**, `x86_64-pc-windows-msvc` and `aarch64-pc-windows-msvc`,
  against Microsoft's CRT, STL and Windows SDK, which the toolchain's own
  `xclang sdk fetch windows --accept-license` fetches into its `sdk/`
  ([MSVC targets](docs/en/guide/cross-compiling.md#msvc-targets)), from every
  host: config files for clang and clang-cl. By default the hybrid CRT:
  the VC runtime and the STL linked statically, UCRT Windows' own DLL, so
  a program loads no `vcruntime140.dll`; the DLLs (`/MD`), all-static and
  the static debug CRT on request. compiler-rt for both, built by xclang
  in `lib/clang/23/lib/windows`: the builtins (named in every object, so
  `__int128` division links), the profile runtime, UBSan, and for x64
  AddressSanitizer (a DLL) and libFuzzer.
- A plain `clang-cl`, and `clang --target=<arch>-pc-windows-msvc`, build
  with the fetched SDK, and without it stop and name `sdk/windows`, where
  they took an installed Visual Studio; `--no-default-config` looks for one
  as before.
- `xclang sdk`: the SDK in use is `sdk/windows` (and `sdk/macos`), a link
  to the one fetched last; `xclang sdk use <name>` switches. A Windows SDK
  holds the config files that name it, the STL's `std` modules and the
  static runtime's PDBs
  ([the xclang command](docs/en/reference/xclang-command.md#the-sdk-in-use)).
- CMake: `XCLANG_TARGET=x86_64-pc-windows-msvc` (or aarch64) builds with
  clang and clang++ and the hybrid CRT (`CMAKE_MSVC_RUNTIME_LIBRARY`
  `MultiThreaded` unless set); `xclang::std` is the STL's `std` and
  `std.compat` for them
  ([CMake](docs/en/integrations/cmake.md#build-for-msvc-targets)).
- **macOS targets from Linux and Windows hosts**:
  `clang++ --target=arm64-apple-macos` (or x86_64) builds against Apple's
  macOS SDK, which the toolchain's own
  `xclang sdk fetch macos --accept-license` fetches into its `sdk/macos`
  ([macOS](docs/en/guide/cross-compiling.md#on-linux-and-windows-hosts)).
  On those hosts the macOS targets' config files begin with
  `-isysroot <CFGDIR>/../sdk/macos`: an `-isysroot` on the command line
  replaces it, and clang no longer reads `SDKROOT` there. On macOS hosts
  nothing changes. The programs are those of a Mac: xclang's libc++,
  ld64.lld's ad-hoc signature for arm64, dSYMs, universal programs by
  `llvm-lipo`, and the sanitizers' dylibs.
- CMake: `XCLANG_TARGET=aarch64-apple-darwin` (or x86_64) on Linux and
  Windows hosts: `CMAKE_SYSTEM_NAME` `Darwin`, `CMAKE_OSX_SYSROOT` the one
  given, else `SDKROOT`, else the toolchain's `sdk/macos`, and no `xcrun`
  ([CMake](docs/en/integrations/cmake.md#build-for-macos-from-linux-or-windows)).
- `xclang sdk fetch macos` takes the preset's SDK, the macOS 27 one too,
  where it passed over SDKs from 27 on.
- **License notices** in every archive (the toolchain, libclang, the ASan
  libclang, the option tables): `share/licenses/<component>/` holds each
  component's license and notice files, `share/licenses/README.md` says
  what each component is, its version, its license and where its source
  is, and `share/licenses/sbom.spdx.json` the same as an SPDX 2.3
  document: LLVM and its runtimes, glibc 2.17, the kernel's UAPI headers
  and NSS's `libfreebl3` of the Linux sysroots (with the conda-forge
  packages, CentOS 7 source RPMs and upstream releases they come from),
  mingw-w64 and winpthreads, zlib, zstd, and Rust's standard library and
  the crates of `bin/xclang`
  ([layout](docs/en/reference/layout.md#licenses)).
- **Reproducible archives**: the same files make the same `.tar.xz`,
  whatever the machine, the time or the number of threads (sorted entries,
  the commit's time, no owner, xz in fixed blocks); each host's archives
  are made twice, on two machines, and compared before a release.
- **Smaller archives**: the headers that targets share are in the archive
  once: libc++'s in `libc++/include/c++/v1` with each target's
  `__config_site` in `libc++/include/<target>/c++/v1` (LLVM's per-target
  runtime layout, under a prefix of its own), and mingw-w64's, the same
  for x64 and arm64, in `mingw-w64/include`; no links. The config files
  name them, so
  `clang --target=...` builds as before. A build that passes
  `--no-default-config` and its own `--sysroot=$XCLANG/<target>` adds
  them itself ([layout](docs/en/reference/layout.md#shared-headers)).
- macOS archives carry no `lib/libLTO.dylib`, as the Linux and Windows
  ones carry no LTO plugin for their system linkers: macOS targets link
  with ld64.lld, and `-fuse-ld=ld` still selects Apple's `ld`, for links
  without LTO.
- **Debug symbols, the same each run**: `xclang_debug_symbols` (Bazel and
  CMake) runs llvm-gsymutil with one thread, so the same program makes the
  same GSYM file, about 1.4 times as slow; `--num-threads=0` in
  `gsymutil_args` / `GSYM_ARGS` undoes it.
  `bazel run @xclang//bazel:llvm-gsymutil -- <absolute .gsym> --address=0x...`
  reads a GSYM with the toolchain's llvm-gsymutil
  ([debugging](docs/en/features/debugging.md)). The rule's documentation
  asks for `-g`: `-gline-tables-only` gives a GSYM without functions.

## [23.1.2.6](https://github.com/clice-io/xclang/releases/tag/23.1.2.6) — 2026-10-05

Built by 23.1.2.5.

- **CMake package** ([docs/en/integrations/cmake.md](docs/en/integrations/cmake.md)), in every toolchain
  archive as `lib/cmake/xclang`, and so in the conda package:
  `find_package(xclang)` gives `xclang::std`, libc++'s `std` and
  `std.compat` modules built for the build, so `import std` works without
  CMake's experimental switches (CMake 3.28, Ninja 1.11); `xclang_add_std()`
  makes one for other language options; `toolchain.cmake` makes the tree a
  build's toolchain, for any of its targets with `XCLANG_TARGET`. A build
  without xclang installed fetches this repository's tag with FetchContent,
  and `packages/cmake/xclang.cmake` downloads the host's toolchain, checked
  against the release's `SHA256SUMS`, into the user's cache.
- **ThinLTO link cache**: `XCLANG_THINLTO_CACHE`, an absolute directory,
  makes the links of libclang's bitcode after the first take seconds
  instead of minutes, with the same program: in Bazel,
  `--repo_env=XCLANG_THINLTO_CACHE=<dir>`, the module makes the directory
  and the toolchains' `thinlto_cache` feature passes it to the target's
  linker ([docs/en/integrations/bazel.md](docs/en/features/libclang.md#the-thinlto-cache), with the
  `.bazelrc` and CI setup); in CMake, `-DXCLANG_THINLTO_CACHE=<dir>` (or the
  environment variable) before `find_package(xclang)`
  ([docs/en/integrations/cmake.md](docs/en/features/libclang.md#the-thinlto-cache)).
- What users build with is under [`packages/`](packages): the Bazel module
  in `packages/bazel`, the CMake package in `packages/cmake`, the conda
  package's activation scripts in `packages/conda`. The module's labels
  (`@xclang//bazel:std`, ...) are the same and the registry's archive holds
  the same tree; a `git_override` of a commit needs `strip_prefix =
  "packages/bazel"` ([docs/en/integrations/bazel.md](docs/en/integrations/bazel.md)).
- **Bazel cross-compiling** ([docs/en/integrations/bazel.md](docs/en/integrations/bazel.md#build-for-another-target)):
  the module registers the host's toolchain for every target of its
  archive, and `@xclang//platforms:<triple>` (`x86_64-w64-mingw32`,
  `aarch64-unknown-linux-gnu`, ...) are platforms for them, with a C library
  constraint (`@xclang//platforms/libc`); `bazel build
  --platforms=@xclang//platforms:x86_64-w64-mingw32 //...` builds for Windows
  from Linux with nothing downloaded but the host's toolchain. The macOS
  targets build on macOS hosts only, and say so elsewhere. `@libclang`,
  `@libclang_asan` and `@xclang//bazel:std` are the target platform's; a
  target's libclang is downloaded only by a build for it.
- **Debug symbols** for a program's release, by the toolchain's own
  dsymutil and llvm-gsymutil (names of `llvm` in every archive): GSYM for
  every target, the dSYM for macOS ones. Bazel: `xclang_debug_symbols`
  (`@xclang//bazel:debug_symbols.bzl`), and rules_cc's `generate_dsym_file`
  feature makes a macOS program's dSYM in its link, ThinLTO's code
  included ([docs/en/integrations/bazel.md](docs/en/features/debugging.md#bazel)); CMake:
  `xclang_debug_symbols(<target>)` ([docs/en/integrations/cmake.md](docs/en/features/debugging.md#cmake)).
- **Bazel: debug information that holds wherever the build ran.** Paths
  in it are relative to the execution root (`-ffile-compilation-dir=.`;
  Mach-O debug maps with `-oso_prefix`), and PE programs have no link time,
  so a program is the same bytes from any sandbox or checkout; debuggers
  map `.` to the workspace's `bazel-<workspace>` ([docs/en/integrations/bazel.md](docs/en/features/debugging.md#debug-in-gdb-lldb-and-vs-code)).
- Bazel: a program's `.stripped` is a release's, by the target's object
  format: ELF and COFF `--strip-unneeded`, Mach-O `--strip-all`, not
  keeping the globals that misname local functions in macOS crash logs
  ([docs/en/features/debugging.md](docs/en/features/debugging.md#strip)).
- Bazel: `@libclang` is the ASan build with `--features=asan`, libraries,
  headers and resource directory together; `xclang_resource_dir` lays the
  resource directory out in `lib/clang` next to a program's `bin/`
  ([docs/en/features/libclang.md](docs/en/features/libclang.md#bazel)).
- libclang: `clang-tidy/clang-tidy-config.h`, as clang-tidy's build
  generates it for xclang's configuration.
- libclang: every target's MC layer (TargetInfo, MC descriptions, assembly
  parser, disassembler), not X86's only, as its headers list: a tool
  registers them all (`InitializeAllTargetInfos()`, `InitializeAllTargetMCs()`,
  `InitializeAllAsmParsers()`, `InitializeAllDisassemblers()`, CMake's
  components of those names) and looks any target up by triple. Bazel:
  `@libclang//:AllTargetsInfos`, `:AllTargetsDescs`, `:AllTargetsAsmParsers`,
  `:AllTargetsDisassemblers`.
- libclang's ASan build is of every target, as the release, with the same
  headers and libraries.
- libclang no longer has Sema's private headers (`TreeTransform.h`,
  `TypeLocBuilder.h`, `CoroutineStmtBuilder.h`), which clice no longer uses.
- Patches: **0009** added, ld64.lld reads the `.tbd` stubs of the macOS 27
  SDK (Xcode 27), which list `arm64e.x1`: macOS programs link against it
  (release/23.x's backport of llvm/llvm-project#222721, in 23.1.3).
- Bazel: the module loads archives without libc++'s ASan build (releases
  before 23.1.2.5) too.
- The README keeps to what xclang is and where it is going; the rest is
  in [docs/](docs). The [roadmap](docs/en/design/roadmap.md) has the targets, their
  tiers and where each stands.

## [23.1.2.5](https://github.com/clice-io/xclang/releases/tag/23.1.2.5) — 2026-10-03

Built by 23.1.2.3.

- **Bazel module** (Bazel 9, rules_cc 0.2.25), published to the clice
  registry, [bazel.clice.io](https://bazel.clice.io): the host's toolchain
  by its sha256 as a hermetic C++ toolchain, `@xclang//bazel:std` for
  `import std`, sanitizer features, libclang (`@libclang`,
  `@libclang_asan`) with the link interfaces of its CMake packages, and the
  option tables (`@llvm_option_inc`) ([docs/en/integrations/bazel.md](docs/en/integrations/bazel.md)).
- **macOS targets link with ld64.lld on macOS too**; before, only Linux and
  Windows hosts did, and macOS used the system's `ld`. `-fuse-ld=ld` still
  selects it, with xclang's `libLTO.dylib`.
- **libc++'s ASan build** for the Linux and macOS targets, in `lib/asan`
  of the target directory (`usr/lib/asan` on Linux): an ASan build
  compiles and links with it (`-isystem <asan>/include`, `-nostdlib++
  <asan>/libc++.a`), and gets `std::string`'s container checks without
  false container-overflow reports. The ASan libclang is built with it.
- Patches: **0007** added, ld64.lld keeps a function's unwind entry when an
  empty section's symbol shares its address, so ThinLTO programs compiled
  and linked by one clang command catch their exceptions on arm64 macOS
  (llvm/llvm-project#225055). **0008** added, `clang -E` writes a raw
  string literal's CRLF line breaks as `\n` and counts its lines, so
  compiling its output gives the same strings and line numbers
  (llvm/llvm-project#122070). **0005** dropped: libc++'s ASan build
  replaces it.

## [23.1.2.4](https://github.com/clice-io/xclang/releases/tag/23.1.2.4) — 2026-09-29

Built by 23.1.2.3; the patches do what 23.1.2.3's did (0004 as sent upstream).

- Windows: `clang++.exe` and the other names of `llvm.exe` start it inside
  their kill-on-close job from the moment it is created. Before, a launcher
  killed while starting it (a build tool's timeout, or its parent's job
  closing) could leave `llvm.exe` suspended, holding its working directory
  and handles.

## [23.1.2.3](https://github.com/clice-io/xclang/releases/tag/23.1.2.3) — 2026-09-27

Built by 23.1.2.2. The first release with [`patches/`](patches):

- **0001**: signature help in a class template whose parameter pack
  follows another parameter no longer crashes clang (clice-io/clice#701,
  llvm/llvm-project#226788).
- **0002**, **0003**: member-access completion hands the consumer an
  unresolved base too, and the base expression as written, for tools that
  resolve dependent types themselves.
- **0004**: a MinGW-built clang, and every tool built on its libraries,
  finds Visual Studio 2017 and later through the Setup API, as an
  MSVC-built clang does (clice-io/clice#714, llvm/llvm-project#226794).
- **0005**: an ASan program no longer shares libc++'s internal functions
  with the uninstrumented `libc++.a`, which gave false container-overflow
  reports (llvm/llvm-project#226789).
- **0006**: `std::format_to` into a string, vector or deque no longer
  writes past its stack buffer after output whose length is a multiple of
  256 (llvm/llvm-project#154670, llvm/llvm-project#226791).

Also:

- A macOS target on a Linux or Windows host links with ld64.lld again;
  23.1.2.2 took the system linker there.
- clang-cl no longer reads the host target's config file, and no longer
  warns about every option in it.
- Config files for `<arch>-pc-linux-gnu` and `<arch>-apple-macosx` too.
- The libclang archives carry compiler-rt's headers, like the toolchain.

## [23.1.2.2](https://github.com/clice-io/xclang/releases/tag/23.1.2.2) — 2026-09-27

Built by 23.1.2.1, the first release built by xclang itself.

- compiler-rt's headers are in clang's resource directory again:
  `<sanitizer/asan_interface.h>`, `<fuzzer/FuzzedDataProvider.h>` and the
  rest.
- clang has no built-in defaults for the C++ library, runtimes and linker;
  the config files choose libc++, compiler-rt, libunwind and lld as before.
  Without them (`--no-default-config`, or libclang's driver inside a tool),
  clang behaves like upstream clang: clice's driver standing in for `g++`
  uses libstdc++.

## [23.1.2.1](https://github.com/clice-io/xclang/releases/tag/23.1.2.1) — 2026-09-26

The first release: LLVM 23.1.2, built by LLVM's own release builds, with
PGO and ThinLTO, for six hosts, each carrying every target.

- Hosts and targets: `x86_64-unknown-linux-gnu`,
  `aarch64-unknown-linux-gnu`, `x86_64-w64-mingw32`, `aarch64-w64-mingw32`,
  `aarch64-apple-darwin`, `x86_64-apple-darwin`; `clang++ --target=<triple>`
  needs nothing else (macOS targets use Xcode's SDK).
- clang and lld are linked statically against xclang's own libc++; the
  Linux toolchain needs glibc 2.17, the macOS one macOS 13.
- Programs link libc++, libc++abi, libunwind and compiler-rt statically.
  Linux targets: glibc 2.17 (`-static` works); Windows targets: mingw-w64
  with UCRT; macOS targets: 13.0.
- compiler-rt: builtins with wide atomics, profile, and for Linux and macOS
  ASan, TSan, LSan, UBSan and libFuzzer.
- GCC's library names (`-latomic`, `-lgcc*`, `-lssp`, `-lstdc++`) and
  `windres` work.
- Windows archives hold no symlinks: every name of `llvm.exe` is a small
  launcher.
- libclang (PGO and ThinLTO bitcode, found by `find_package(Clang)`), its
  ASan build for Linux x64 and macOS arm64, and the option tables.

clice ([clice#712](https://github.com/clice-io/clice/pull/712)) and catter
([catter#154](https://github.com/clice-io/catter/pull/154)) build with it.

From 2026-09-27, every release is a conda package on
[conda.clice.io](https://conda.clice.io), 23.1.2.1 too (build 1): one
`xclang` package per host with every target, under `$PREFIX/opt/xclang`,
and the noarch `llvm-option-inc`.
