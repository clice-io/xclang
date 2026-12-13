# C++26 reflection

With `-std=c++26 -freflection`, Clang adds the resource directory's
`include/cxx` to the header search path and defines
`__cpp_impl_reflection` as `202506L`. Both `<meta>` and `<version>` define
`__cpp_lib_reflection` as `202506L`.

- `^^` preserves the written operand and its source range for visitors.
  Both constant evaluators use the same reflection kinds and normalize
  type sugar while preserving the identity of aliases.
- Type, expression, member and template splices can defer lookup until
  instantiation. The AST preserves both the selector and the declaration
  it names. For example, in `&[:key:]` an editor can navigate from
  `key` to the selector and from the splice to the field. A member or
  template splice whose selector is a pack expands with it, as in
  `(p->[:Fields:] + ...)`.
- `<type_traits>` provides `std::is_reflection` and `std::is_consteval_only`
  independently of `<meta>`. A reflection is a fundamental scalar type.
- `<meta>` exposes queries for types, declarations, layout and access.
  A `consteval` block can enumerate fields, substitute their types into a
  template and pass the resulting member descriptions to
  `define_aggregate` to complete a forward declaration.
- An argument of type `std::meta::info` makes `std::meta` an associated
  namespace, through `std::meta::operators`, so `members_of(^^T, ctx)`
  resolves unqualified. Pointers, arrays, functions and template
  arguments built from `std::meta::info` carry the same association.
  `reflect_constant` takes `const T&`: it accepts a constant lvalue, and
  rejects an array, which no longer decays to a pointer.
- libc++'s `std` module, built with `-freflection`, includes `<meta>` and
  exports `std::meta` with `std::is_reflection` and
  `std::is_consteval_only`, so `import std;` is enough to reflect. Built
  without the option, the module is what it was.
- PCH serialization and AST import preserve reflection operands.
  Both the Itanium and Microsoft manglers encode reflection template
  arguments. On Microsoft targets, xclang uses a custom `$R` encoding.
  Object reflections retain the path to the subobject, so two equal
  values at different array indices name distinct specializations.

- Upstream: [#190356](https://github.com/llvm/llvm-project/pull/190356),
  [#211653](https://github.com/llvm/llvm-project/pull/211653),
  [#237106](https://github.com/llvm/llvm-project/pull/237106) and
  [#250681](https://github.com/llvm/llvm-project/pull/250681); types and
  aliases from the proposed
  [#232074](https://github.com/llvm/llvm-project/pull/232074/commits/1382316cd5d5609cd9a55067e5bb7f1fb1d6cd47);
  the C++ resource header search from
  [#237637](https://github.com/llvm/llvm-project/pull/237637). The
  `SemaType.cpp` change is main's.
- From: those PRs, ported to 23.1.6 and carried to 23.1.7 unchanged: the bytecode interpreter, `APValue`'s
  storage and serialization adapted to it.
- The Clang tests exercise parsing, constant evaluation, PCH and code
  generation. The header tests use both constant evaluators.
- Checked: applies to 23.1.7 with `patch -p1 -F0` after the patches
  before it; 23.1.7 was not built with it here. Against a clang 23.1.6
  built with the series as it was for 23.1.6 (`-O0`, no
  assertions, only the `clang` target), `llvm-lit` over all of
  `clang/test` gives 17919 passes, 5938 unsupported, 26 expected failures
  and 1086 failures, none in a test of this patch: 1073 run a tool that
  build lacks (`c-index-test`, `clang-scan-deps`, `opt` and others), 8
  need `llvm-ifs`, 4 overflow the 8 MiB stack of the `-O0` build and pass
  with `ulimit -s unlimited`, and `Format/docs_updated.test` compares the
  docs with the `clang-format` on `PATH`. `AllClangUnitTests` passes
  27156 tests and skips 5. libc++'s `std` module precompiles with and without
  `-freflection`, and a source with `import std;` alone enumerates
  fields, calls a metafunction unqualified, splices and defines an
  aggregate. The smoke test compiles a `<meta>` source and that importer;
  run on a release tree carrying that clang, its headers and the module
  sources, both compile, and the 33 checks that fail are the ones that
  build cannot pass: 32 AArch64 compiles, its only target being X86, and
  mimalloc.
