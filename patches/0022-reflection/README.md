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
- Use `-freflection-latest` to enable reflection and all five extensions.
  With `-freflection`, select extensions individually with
  `-fparameter-reflection`, `-fannotation-attributes`,
  `-fattribute-reflection`, `-fentity-proxy-reflection` and
  `-fexpansion-statements`. The same options apply when building the
  `std` module and compiling its importers.
- `reflect_invoke` evaluates a call from reflected arguments.
  `define_enum` and `define_unscoped_enum` complete forward declarations.
  `std::define_static_array` materializes a range for use in `template for`.
  `std::define_encoded_static_string` converts UTF-8 to the requested
  character type.

- Upstream: [#190356](https://github.com/llvm/llvm-project/pull/190356),
  [#211653](https://github.com/llvm/llvm-project/pull/211653),
  [#237106](https://github.com/llvm/llvm-project/pull/237106) and
  [#250681](https://github.com/llvm/llvm-project/pull/250681); types and
  aliases from the proposed
  [#232074](https://github.com/llvm/llvm-project/pull/232074/commits/1382316cd5d5609cd9a55067e5bb7f1fb1d6cd47);
  the C++ resource header search from
  [#237637](https://github.com/llvm/llvm-project/pull/237637).
- The extensions draw on [Bloomberg's clang-p2996](https://github.com/bloomberg/clang-p2996/tree/9794ab9e4f182e1d97e44a68b944ad364a7d4c9e).
  Both constant evaluators use the same reflection queries and `APValue`
  representation.
- The Clang tests exercise parsing, constant evaluation, PCH and code
  generation. The header tests use both constant evaluators.
- The 23.1.7 build exercises the reflection tests for modules, PCH and
  constant evaluation. The integration case uses parameter names, default
  arguments, annotations and field iteration with both constant evaluators
  through `<meta>` and with the default evaluator through `import std;`.
  Unscoped enumerators retain their enclosing namespace membership.
  A default-initialized scalar reflection follows the usual scalar rules.
  Use `std::meta::info{}` for a null reflection.
