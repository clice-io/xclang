# C++26 reflection

With `-std=c++26 -freflection`, Clang adds the resource directory's
`include/cxx` to the header search path and defines
`__cpp_impl_reflection` as `202506L`. Both `<meta>` and `<version>` define
`__cpp_lib_reflection` as `202506L`.

- `^^` preserves the written operand and its source range for visitors.
  Both constant evaluators use the same reflection kinds and normalize
  type sugar while preserving the identity of aliases. Qualify non-static
  member functions as `^^S::f`, including inside `S`. The
  [address-of rule](https://cplusplus.github.io/CWG/issues/3166.html)
  allows the selected function to be deleted.
- Type, expression, member and template splices can defer lookup until
  instantiation. In `&[:key:]`, the AST retains the reference to the
  selector `key` and the splice's reference to the field. A member or
  template splice whose selector is a pack expands with it, as in
  `(p->[:Fields:] + ...)`.
- `<type_traits>` provides `std::is_reflection` and `std::is_consteval_only`
  independently of `<meta>`. A reflection is a fundamental scalar type.
  A pointer to member `T C::*` is consteval-only if either `T` or `C`
  is [consteval-only](https://cplusplus.github.io/CWG/issues/3101.html).
- `<meta>` exposes queries for types, declarations, layout and access.
  A `consteval` block can enumerate fields, substitute their types into a
  template and pass the resulting member descriptions to
  `define_aggregate` to complete a forward declaration. Each description
  needs a name or a bit-field width. The name `"_"` may repeat.
  A generated union with a non-trivially destructible alternative has an
  empty destructor, leaving destruction of the active member to its owner.
  For closures, `members_of` lists the call operator or its template and
  the unnamed capture fields, subject to the requested access context.
  Using an inherited constructor leaves the derived class's member list
  unchanged.
- For a data member description, `size_of` and `alignment_of` follow the
  [C++26 layout wording](https://eel.is/c++draft/meta.reflection.layout).
  They accept ordinary members. Use `bit_size_of` for bit-fields. This
  corrects the reversed width condition on `size_of` in P2996R13.
- An argument of type `std::meta::info` makes `std::meta` an associated
  namespace, through `std::meta::operators`, so `members_of(^^T, ctx)`
  resolves unqualified. Pointers, arrays, functions and template
  arguments built from `std::meta::info` carry the same association.
  `reflect_constant` takes `const T&` as specified in the
  [P2996R13 synopsis](https://www.open-std.org/jtc1/sc22/wg21/docs/papers/2025/p2996r13.html).
  The detailed wording in `[meta.reflection.result]` uses a by-value
  parameter. Clang copies class lvalues for value reflection and rejects
  array arguments.
- libc++'s `std` module, built with `-freflection`, includes `<meta>` and
  exports `std::meta` with `std::is_reflection` and
  `std::is_consteval_only`, so `import std;` is enough to reflect.
- PCH serialization and AST import preserve reflection operands.
  Both the Itanium and Microsoft manglers encode reflection template
  arguments. On Microsoft targets, xclang uses a custom `$R` encoding.
  Object reflections preserve the identity of lifetime-extended
  temporaries and the path to each subobject. Debug information retains
  specialization names such as `Column<^^Row::amount>` without assigning
  runtime values to reflections.
- Use `-freflection-latest` to enable reflection and all extensions.
  With `-freflection`, select extensions individually with
  `-fparameter-reflection`, `-fannotation-attributes`,
  `-fattribute-reflection`, `-fentity-proxy-reflection` and
  `-fexpansion-statements`. The same options apply when building the
  `std` module and compiling its importers.
- `-freflection` includes `std::define_static_array`, `std::define_static_string`
  and [`std::meta::is_structural_type`](https://wg21.link/P3856R8).
  `-freflection-latest` also exposes `reflect_invoke`, `is_trivial_type`,
  `is_access_specified`, `std::define_encoded_static_string` and the
  enumeration builders `enumerator_spec`, `define_enum` and
  `define_unscoped_enum` through both `<meta>` and `import std;`.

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
- The Clang tests exercise parsing, constant evaluation, PCH, module
  visibility, definition matching and code generation. Both constant
  evaluators handle `<meta>` and `import std;` in the 23.1.7 build.
  Unscoped enumerators retain their enclosing namespace membership.
  Default-initializing `std::meta::info` produces a null reflection, including
  for array elements and class members.
