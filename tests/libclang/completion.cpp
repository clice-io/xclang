// Code completion through a CodeCompletionHook (patches/0021), as clice
// completes: the hook produces the results of a member access itself, leaves
// an ordinary name to Sema, and gives the type expected of a braced argument
// from the overloads, where Sema has none as they disagree.
#include "clang/Basic/Diagnostic.h"
#include "clang/Basic/SourceManager.h"
#include "clang/Frontend/CompilerInstance.h"
#include "clang/Frontend/CompilerInvocation.h"
#include "clang/Frontend/FrontendActions.h"
#include "clang/Lex/Preprocessor.h"
#include "clang/Sema/CodeCompleteConsumer.h"
#include "clang/Sema/Sema.h"
#include "clang/Sema/SemaCodeCompletion.h"
#include "llvm/ADT/SmallString.h"
#include "llvm/Support/FileSystem.h"
#include "llvm/Support/raw_ostream.h"

#include <algorithm>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

namespace {

const char source[] = R"cpp(struct A { int x; int y; };
struct B { int z; };
void f(A);
void f(B);
struct S { int member; };
void member() { S s; s.member = 1; }
void ordinary() { int local_value = 0; local_value = 1; }
void designator() { f({.x = 1, .y = 2}); }
)cpp";

/// What the hook saw.
struct Seen {
  bool ordinaryName = false;
  unsigned candidates = 0;
  bool beforePoint = false;
  std::string expected, designatorBase;
  bool lbrace = false;
};

std::string recordName(clang::QualType type) {
  const clang::RecordDecl *record = type.isNull() ? nullptr : type.getNonReferenceType()->getAsRecordDecl();
  return record ? record->getNameAsString() : "none";
}

class Hook : public clang::CodeCompletionHook {
public:
  explicit Hook(Seen &seen) : seen(seen) {}

  /// Produces the results itself: one keyword.
  bool CodeCompleteMemberReferenceExpr(clang::Sema &sema, clang::Scope *, clang::Expr *, clang::Expr *,
                                       clang::SourceLocation, bool, bool, clang::QualType) override {
    clang::CodeCompletionResult result("hooked");
    sema.CodeCompletion().CodeCompleter->ProcessCodeCompleteResults(
        sema, clang::CodeCompletionContext(clang::CodeCompletionContext::CCC_DotMemberAccess), &result, 1);
    return true;
  }

  /// Leaves it to Sema.
  bool CodeCompleteOrdinaryName(clang::Sema &, clang::Scope *, ParserCompletionContext) override {
    seen.ordinaryName = true;
    return false;
  }

  /// Takes the overload whose parameter is A. Asked before the point is
  /// reached, for the type of the braced initializer the point is in.
  bool ExpectedArgumentType(clang::Sema &sema, unsigned currentArg,
                            llvm::ArrayRef<clang::CodeCompleteConsumer::OverloadCandidate> candidates,
                            clang::SourceLocation, bool, clang::QualType &expected) override {
    seen.candidates = candidates.size();
    seen.beforePoint |= !sema.getPreprocessor().isCodeCompletionReached();
    for (const auto &candidate : candidates) {
      if (recordName(candidate.getParamType(currentArg)) == "A") expected = candidate.getParamType(currentArg);
    }
    seen.expected = recordName(expected);
    return !expected.isNull();
  }

  bool CodeCompleteDesignator(clang::Sema &sema, clang::QualType baseType, llvm::ArrayRef<clang::Expr *>,
                              const clang::Designation &, clang::SourceLocation lbraceLoc) override {
    seen.designatorBase = recordName(baseType);
    seen.lbrace = lbraceLoc.isValid() && *sema.getSourceManager().getCharacterData(lbraceLoc) == '{';
    return false;
  }

private:
  Seen &seen;
};

class Consumer : public clang::CodeCompleteConsumer {
public:
  Consumer(Seen &seen, std::vector<std::string> &names)
      : clang::CodeCompleteConsumer(clang::CodeCompleteOptions()), hook(seen), names(names),
        info(std::make_shared<clang::GlobalCodeCompletionAllocator>()) {}

  clang::CodeCompletionHook *getHook() override { return &hook; }

  void ProcessCodeCompleteResults(clang::Sema &, clang::CodeCompletionContext, clang::CodeCompletionResult *results,
                                  unsigned count) override {
    for (unsigned i = 0; i < count; ++i) {
      const clang::CodeCompletionResult &result = results[i];
      if (result.Kind == clang::CodeCompletionResult::RK_Declaration) {
        names.push_back(result.Declaration->getNameAsString());
      } else if (result.Kind == clang::CodeCompletionResult::RK_Keyword) {
        names.push_back(result.Keyword);
      }
    }
  }

  clang::CodeCompletionAllocator &getAllocator() override { return info.getAllocator(); }
  clang::CodeCompletionTUInfo &getCodeCompletionTUInfo() override { return info; }

private:
  Hook hook;
  std::vector<std::string> &names;
  clang::CodeCompletionTUInfo info;
};

/// Completes `file`, which holds `source`, right after the first `after`
/// in it.
std::vector<std::string> complete(const std::string &file, const char *after, Seen &seen) {
  std::string text = source;
  size_t offset = text.find(after) + std::strlen(after);
  unsigned line = 1 + std::count(text.begin(), text.begin() + offset, '\n');
  unsigned column = 1 + offset - (text.rfind('\n', offset - 1) + 1);

  clang::DiagnosticOptions diagOptions;
  clang::IgnoringDiagConsumer ignore;
  clang::DiagnosticsEngine diags(new clang::DiagnosticIDs, diagOptions, &ignore, false);
  auto invocation = std::make_shared<clang::CompilerInvocation>();
  const char *args[] = {"-fsyntax-only", "-x", "c++", "-std=c++20", file.c_str()};
  if (!clang::CompilerInvocation::CreateFromArgs(*invocation, args, diags)) return {"<invalid arguments>"};
  invocation->getFrontendOpts().CodeCompletionAt = {file, line, column};

  std::vector<std::string> names;
  clang::CompilerInstance instance(invocation);
  instance.createVirtualFileSystem();
  instance.createDiagnostics(new clang::IgnoringDiagConsumer, true);
  instance.setCodeCompletionConsumer(new Consumer(seen, names));
  clang::SyntaxOnlyAction action;
  instance.ExecuteAction(action);
  return names;
}

bool has(const std::vector<std::string> &names, const char *name) {
  return std::find(names.begin(), names.end(), name) != names.end();
}

} // namespace

int main() {
  llvm::SmallString<128> file;
  int fd;
  if (llvm::sys::fs::createTemporaryFile("completion", "cpp", fd, file)) return 1;
  {
    llvm::raw_fd_ostream out(fd, /*shouldClose=*/true);
    out << source;
  }
  std::string path(file.str());

  Seen member;
  std::vector<std::string> names = complete(path, "s.", member);
  std::string list;
  for (const std::string &name : names) list += (list.empty() ? "" : " ") + name;
  llvm::outs() << "member: " << list << "\n";

  Seen ordinary;
  names = complete(path, "int local_value = 0; ", ordinary);
  llvm::outs() << "ordinary: hook " << ordinary.ordinaryName << " local_value " << has(names, "local_value") << "\n";

  Seen designator;
  names = complete(path, "f({.x = 1, .", designator);
  llvm::outs() << "designator: candidates " << designator.candidates << " before the point " << designator.beforePoint
               << " expected " << designator.expected << " base " << designator.designatorBase << " lbrace "
               << designator.lbrace << " y " << has(names, "y") << "\n";

  llvm::sys::fs::remove(file);
}
