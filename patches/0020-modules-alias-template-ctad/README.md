# C++20 modules: an exported alias template's CTAD after an import

A class template whose header a named module includes in its global module
fragment, and an alias template of it that the module exports, which the
module itself deduces arguments for (`Err(0)`): an importer that includes
the header too and deduces through the alias (`Err(42)`) is told the
deduction is ambiguous, with the same guide as both candidates. GCC
accepts it. The report met it with an alias of `std::unexpected` in a
module.

The deduction guide that clang synthesizes for the alias from the class
template's guide got no module ownership of its own, and the guides of the
alias were matched with the class template's by declaration, not by first
declaration: the importer's guide, a redeclaration of the module's, was
taken for another one. The patch is upstream's fix as merged: the
synthesized guide and its template get the ownership of the template they
come from, and the guides are compared by their canonical declarations.
With its test, `clang/test/Modules/pr245967.cppm`.

- Upstream: [#245967](https://github.com/llvm/llvm-project/issues/245967)
  (the report, closed); fix in
  [#246565](https://github.com/llvm/llvm-project/pull/246565), merged into
  main for LLVM 24 as 5ca68f2035689d1a0a1e9fd52914501e8d381621; no backport
  to release/23.x.
- From: 5ca68f2035689d1a0a1e9fd52914501e8d381621 as it is, regenerated
  against 23.1.6, whose `SemaTemplateDeductionGuide.cpp` it applies to with
  offsets of up to three lines.
- Checked: applies to 23.1.6, 23.1.7 and 23.1.8 with `patch -F0` after the
  patches before it; 23.1.7 and 23.1.8 changed none of its files. The
  declarations it uses (`trackLocalOwningModule`, `setModuleOwnershipKind`,
  `setLocalOwningModule`, which is public) are in 23.1.6's to 23.1.8's
  headers. The smoke test precompiles the issue's module and compiles its
  importer on every host.
