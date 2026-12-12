# Patches

Changes to LLVM that xclang builds with, each in a directory of its own:
the patch against the llvm-project release (`llvm-project-<version>.src`,
paths `a/…`, `b/…`) and a README saying what it changes, why, and where it
stands upstream. `toolchain/common.ts` applies them in the order of the
directory names, right after unpacking the source, so a release's tag holds
the exact series its build used; the libclang manifest lists them
(`XCLANG_PATCHES`).

A patch comes with the check it was made against (see its README); a new
LLVM version means checking each again, dropping those upstream took.

## 0022 — C++26 type reflection

With `-std=c++26 -freflection`, Clang passes the flag to the frontend,
represents reflected types and aliases as `std::meta::info`, and provides
`std::meta::is_type` in the resource header `<meta>`. The source range
includes `^^` and AST visitors see the written type. This lets editors
resolve references inside reflection expressions, including in templates.

The LLVM changes are [#190356](https://github.com/llvm/llvm-project/pull/190356),
[#211653](https://github.com/llvm/llvm-project/pull/211653),
[#237106](https://github.com/llvm/llvm-project/pull/237106) and
[#250681](https://github.com/llvm/llvm-project/pull/250681), with type and
alias support from the proposed [#232074](https://github.com/llvm/llvm-project/pull/232074/commits/1382316cd5d5609cd9a55067e5bb7f1fb1d6cd47).
The C++ resource header search follows [#237637](https://github.com/llvm/llvm-project/pull/237637)
when reflection is enabled. The Microsoft pointer qualifier handling follows
[upstream SemaType.cpp](https://github.com/llvm/llvm-project/blob/main/clang/lib/Sema/SemaType.cpp).
The port adapts the interpreter, value storage and serialization to LLVM
23.1.6. The patch includes Clang tests for parsing, constant evaluation,
precompiled headers and template argument mangling.
