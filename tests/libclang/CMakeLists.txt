# A tool built on libclang the way clice is: find_package(Clang) on the
# unpacked archive, compiled and linked by the xclang toolchain of the same
# host (tests/libclang/libclang.ts).
cmake_minimum_required(VERSION 3.20)
project(libclang-consumer CXX)

find_package(Clang REQUIRED CONFIG)

add_executable(consumer main.cpp)
set_target_properties(consumer PROPERTIES CXX_STANDARD 17)
target_compile_options(consumer PRIVATE -fno-rtti)
target_include_directories(consumer SYSTEM PRIVATE ${LLVM_INCLUDE_DIRS} ${CLANG_INCLUDE_DIRS})
target_link_libraries(consumer PRIVATE clangBasic clangLex LLVMSupport)

# A crash's stack trace as a tool on libclang prints it (libclang.ts),
# with -g for llvm-symbolizer to name the tool's frames, and -O0: optimized,
# a function that always traps is noreturn, and the return address of its
# call names the function after the caller.
add_executable(stacktrace stacktrace.cpp)
set_target_properties(stacktrace PROPERTIES CXX_STANDARD 17)
target_compile_options(stacktrace PRIVATE -fno-rtti -g -O0)
target_include_directories(stacktrace SYSTEM PRIVATE ${LLVM_INCLUDE_DIRS})
target_link_libraries(stacktrace PRIVATE LLVMSupport)

# Every target's MC layer, as CMake's components name it; in archives that
# have it (not before 23.1.2.6: tests/libclang/libclang.ts requires it).
if(TARGET LLVMAArch64AsmParser)
    llvm_map_components_to_libnames(targets_libraries
        AllTargetsInfos AllTargetsDescs AllTargetsAsmParsers AllTargetsDisassemblers)
    add_executable(targets targets.cpp)
    set_target_properties(targets PROPERTIES CXX_STANDARD 17)
    target_compile_options(targets PRIVATE -fno-rtti)
    target_include_directories(targets SYSTEM PRIVATE ${LLVM_INCLUDE_DIRS})
    target_link_libraries(targets PRIVATE ${targets_libraries} LLVMMC LLVMSupport LLVMTargetParser)
endif()

# Code completion through a CodeCompletionHook (patches/0021), in archives
# that have it (from 23.1.6.2: tests/libclang/libclang.ts says which).
if(XCLANG_COMPLETION_HOOK)
    add_executable(completion completion.cpp)
    set_target_properties(completion PROPERTIES CXX_STANDARD 17)
    target_compile_options(completion PRIVATE -fno-rtti)
    target_include_directories(completion SYSTEM PRIVATE ${LLVM_INCLUDE_DIRS} ${CLANG_INCLUDE_DIRS})
    target_link_libraries(completion PRIVATE clangFrontend clangSema clangParse clangAST clangLex clangBasic LLVMSupport)
endif()

# clang-include-cleaner's public headers and library, in archives that carry
# them (from 23.1.8.2: tests/libclang/libclang.ts says which).
if(XCLANG_INCLUDE_CLEANER)
    add_executable(include_cleaner include_cleaner.cpp)
    set_target_properties(include_cleaner PROPERTIES CXX_STANDARD 17)
    target_compile_options(include_cleaner PRIVATE -fno-rtti)
    target_include_directories(include_cleaner SYSTEM PRIVATE ${LLVM_INCLUDE_DIRS} ${CLANG_INCLUDE_DIRS})
    target_link_libraries(include_cleaner PRIVATE
        clangIncludeCleaner clangAST clangBasic clangFormat clangLex clangToolingInclusionsStdlib LLVMSupport)
endif()

# Under xclang's CMake package (tests/cmake), its debug symbols too.
if(COMMAND xclang_debug_symbols)
    target_compile_options(consumer PRIVATE -g)
    xclang_debug_symbols(consumer)
endif()
