// Exercises clang-include-cleaner's public headers (Analysis.h,
// IncludeSpeller.h, Record.h, Types.h) and links against libclangIncludeCleaner.
#include "clang-include-cleaner/Analysis.h"
#include "clang-include-cleaner/IncludeSpeller.h"
#include "clang-include-cleaner/Record.h"
#include "clang-include-cleaner/Types.h"
#include "clang/AST/ASTConsumer.h"
#include "clang/Basic/Diagnostic.h"
#include "clang/Basic/FileManager.h"
#include "clang/Basic/LangOptions.h"
#include "clang/Basic/SourceManager.h"
#include "clang/Basic/TargetInfo.h"
#include "clang/Basic/TargetOptions.h"
#include "clang/Format/Format.h"
#include "clang/Lex/DirectoryLookup.h"
#include "clang/Lex/HeaderSearch.h"
#include "clang/Lex/HeaderSearchOptions.h"
#include "clang/Lex/ModuleLoader.h"
#include "clang/Lex/PPCallbacks.h"
#include "clang/Lex/Preprocessor.h"
#include "clang/Lex/PreprocessorOptions.h"
#include "clang/Tooling/Inclusions/StandardLibrary.h"
#include "llvm/ADT/IntrusiveRefCntPtr.h"
#include "llvm/Support/MemoryBuffer.h"
#include "llvm/Support/VirtualFileSystem.h"
#include "llvm/Support/raw_ostream.h"

#include <memory>
#include <string>

int main() {
#ifdef _WIN32
  const std::string root = "C:\\test";
  const std::string sep = "\\";
#else
  const std::string root = "/test";
  const std::string sep = "/";
#endif
  const std::string mainPath = root + sep + "main.cpp";
  const std::string keptPath = root + sep + "kept.h";
  const std::string macroPath = root + sep + "macro.h";
  const std::string unusedPath = root + sep + "unused.h";
  const std::string mainCode =
      "#include \"kept.h\" // IWYU pragma: keep\n"
      "#include \"macro.h\"\n"
      "#include \"unused.h\"\n"
      "int x = USED_MACRO;\n";

  auto vfs = llvm::makeIntrusiveRefCnt<llvm::vfs::InMemoryFileSystem>();
  vfs->setCurrentWorkingDirectory(root);
  vfs->addFile(mainPath, 0, llvm::MemoryBuffer::getMemBuffer(mainCode));
  vfs->addFile(keptPath, 0, llvm::MemoryBuffer::getMemBuffer("#pragma once\nint kept_sym = 0;\n"));
  vfs->addFile(macroPath, 0, llvm::MemoryBuffer::getMemBuffer("#pragma once\n#define USED_MACRO 42\n"));
  vfs->addFile(unusedPath, 0, llvm::MemoryBuffer::getMemBuffer("#pragma once\nint unused_sym = 0;\n"));

  clang::FileManager files(clang::FileSystemOptions{}, vfs);
  clang::DiagnosticOptions diagOptions;
  clang::DiagnosticsEngine diags(new clang::DiagnosticIDs, diagOptions, new clang::IgnoringDiagConsumer, true);
  clang::SourceManager sources(diags, files);
  auto mainFile = files.getOptionalFileRef(mainPath);
  if (!mainFile) return 1;
  sources.setMainFileID(sources.createFileID(*mainFile, clang::SourceLocation(), clang::SrcMgr::C_User));

  clang::LangOptions lang;
  lang.CPlusPlus = true;
  lang.LineComment = true;
  clang::TargetOptions targetOptions;
  targetOptions.Triple = "x86_64-unknown-linux-gnu";
  llvm::IntrusiveRefCntPtr<clang::TargetInfo> target(clang::TargetInfo::CreateTargetInfo(diags, targetOptions));
  if (!target) return 1;

  clang::HeaderSearchOptions hsOptions;
  clang::HeaderSearch headerSearch(hsOptions, sources, diags, lang, target.get());
  if (auto dir = files.getOptionalDirectoryRef(root)) {
    headerSearch.AddSearchPath(clang::DirectoryLookup(*dir, clang::SrcMgr::C_User, false), /*isAngled=*/false);
  }

  // Record.h: PragmaIncludes, RecordedPP and RecordedAST.
  clang::include_cleaner::PragmaIncludes pragmas;
  clang::include_cleaner::RecordedPP recordedPP;
  clang::include_cleaner::RecordedAST recordedAST;
  std::unique_ptr<clang::ASTConsumer> consumer = recordedAST.record();
  if (!consumer) return 1;

  clang::PreprocessorOptions ppOptions;
  clang::TrivialModuleLoader moduleLoader;
  clang::Preprocessor pp(ppOptions, diags, lang, sources, headerSearch, moduleLoader);
  pp.Initialize(*target);
  pragmas.record(pp);
  pp.addPPCallbacks(recordedPP.record(pp));

  pp.EnterMainSourceFile();
  clang::Token token;
  do {
    pp.Lex(token);
  } while (token.isNot(clang::tok::eof));
  pp.EndSourceFile();

  // Analysis.h, Types.h, IncludeSpeller.h: walkUsed, analyze, spellHeader and fixIncludes.
  const clang::FileEntry *mainEntry = sources.getFileEntryForID(sources.getMainFileID());
  unsigned walked = 0;
  std::string physicalSpelled;
  bool matched = false;
  clang::include_cleaner::walkUsed(
      {}, recordedPP.MacroReferences, &pragmas, pp,
      [&](const clang::include_cleaner::SymbolReference &, llvm::ArrayRef<clang::include_cleaner::Header> providers) {
        ++walked;
        if (!providers.empty()) {
          physicalSpelled = clang::include_cleaner::spellHeader({providers.front(), headerSearch, mainEntry});
          matched = !recordedPP.Includes.match(providers.front()).empty();
        }
      });

  auto stdVector = clang::tooling::stdlib::Header::named("<vector>");
  if (!stdVector) return 1;
  clang::include_cleaner::Header vecHeader(*stdVector);
  std::string stdSpelled = clang::include_cleaner::spellHeader({vecHeader, headerSearch, mainEntry});

  clang::include_cleaner::AnalysisResults results =
      clang::include_cleaner::analyze({}, recordedPP.MacroReferences, recordedPP.Includes, &pragmas, pp);
  results.Missing.emplace_back(stdSpelled, vecHeader);
  std::string fixed =
      clang::include_cleaner::fixIncludes(results, mainPath, mainCode, clang::format::getLLVMStyle());

  llvm::outs() << "spelled " << stdSpelled
               << " physical " << physicalSpelled
               << " matched " << matched
               << " unused " << results.Unused.size()
               << " walked " << walked << "\n"
               << fixed;

  bool ok = stdSpelled == "<vector>" &&
            physicalSpelled == "\"macro.h\"" &&
            matched &&
            walked == 1 &&
            results.Unused.size() == 1 &&
            results.Unused[0]->Spelled == "unused.h" &&
            fixed.find("#include <vector>") != std::string::npos &&
            fixed.find("#include \"kept.h\"") != std::string::npos &&
            fixed.find("#include \"macro.h\"") != std::string::npos &&
            fixed.find("unused.h") == std::string::npos;
  return ok ? 0 : 1;
}
