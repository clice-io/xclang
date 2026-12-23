# A hook into Sema's code completion

clice completes code with libclang's code completion. Where Sema's results
are wrong or missing for it (a member of a dependent base, an argument whose
overloads disagree on its type), each case so far was a patch to Sema here
(0002, 0003). The patch gives a code-completion consumer a hook that sees
each of Sema's entry points first and can produce the results itself, so
that the next case is clice's code:

- `CodeCompleteConsumer::getHook()` returns the consumer's
  `CodeCompletionHook`, null by default (clang/include/clang/Sema/
  CodeCompleteConsumer.h).
- `CodeCompletionHook` (clang/include/clang/Sema/SemaCodeCompletion.h) has
  a virtual member function for each entry point of `SemaCodeCompletion`,
  the `CodeComplete*` and `Produce*SignatureHelp` functions the parser
  calls (65 in LLVM 23.1.8), of the same name, taking the `Sema` and the
  entry point's parameters, and for `Produce*SignatureHelp` the
  `QualType &` they return. Each entry point starts by calling it; true
  means the hook has produced the results, and Sema does nothing more. All
  return false unless overridden.
- `ExpectedArgumentType` gets the overloads of a call, a braced initializer
  or a template argument list before Sema merges their parameter types into
  the type expected of the argument, which is none when they differ. Sema
  asks for it also before the code-completion point is reached: the
  designators of `f({.x = 1, .^})`, with `f(A)` and `f(B)`, come from the
  type of that braced initializer
  ([clice#1175](https://github.com/clice-io/clice/issues/1175)).
- `CodeCompleteDesignator` gets the location of the initializer list's `{`.

Without a hook, as in clangd and `clang -code-completion-at`, Sema
completes as before. The patch adds a virtual function to
`CodeCompleteConsumer` and a parameter to
`SemaCodeCompletion::CodeCompleteDesignator`: everything using them is
built with it.

At an LLVM upgrade, `hook.ts` writes and checks the part of the patch that
follows from `SemaCodeCompletion`: the hook's member function for each entry
point and the call that starts each entry point's definition. The rest is
written by hand: `getHook()`, the head of `CodeCompletionHook`
(`ExpectedArgumentType` and the types it names), the call in
`ProduceSignatureHelp`, and the `{` location (clang/include/clang/Parse/
Parser.h, clang/lib/Parse/ParseInit.cpp). In a git checkout of the new
release with the patches before 0021 committed:

```sh
patch -p1 -F0 -i 0021.patch     # what does not apply: by hand, or with fuzz
node patches/0021-completion-hook/hook.ts <llvm-project> --write
git clang-format                # the changed lines
node patches/0021-completion-hook/hook.ts <llvm-project>
git diff > 0021.patch
```

The check fails on an entry point added, removed or changed upstream, on
a hook function that is no entry point's, and on a definition that does not
start with its call.

- Upstream: not submitted: an extension point for clice, which nothing in
  LLVM uses.
- From: written here, after clice's prototype of 2026-12-01.
- Checked: regenerated against 23.1.7 after dropping 0002 and 0003; applies
  to 23.1.7 and 23.1.8 with `patch -F0` after the patches before it; `hook.ts`
  passes (23.1.7 and 23.1.8 changed none of its files). tests/libclang (`completion.cpp`)
  completes through a hook: one that produces the results of a member access
  replaces Sema's, one that leaves an ordinary name to Sema has Sema's, and
  the type it gives `f({.x = 1, .^})` from the overloads, asked before the
  point, gives the designators of `A`, with the `{` location. Tested against
  a clang 23.1.6 with assertions and ASan, built with the series, whose
  CodeCompletion and Index tests give what they give without 0021: 472
  pass, and `Index/complete-arrow-dot.cpp` failed only on the context that
  0002 reported (now dropped). The test passes on the eight hosts of run
  [46462835996](https://github.com/clice-io/xclang/actions/runs/46462835996).
