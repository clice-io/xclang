# find_package(xclang): import std and import std.compat for a build that
# xclang's clang compiles, as a library to link.
#
#   xclang::std         libc++'s std and std.compat modules (with
#                       -stdlib=platform, XCLANG_STDLIB=platform of the
#                       toolchain file, those of the platform's C++ library:
#                       Microsoft's STL for an MSVC target), built for the
#                       build's target with the settings of the directory
#                       that called find_package(xclang), as they stand at
#                       the end of its CMakeLists.txt; with CMake 4.5 and
#                       later, CMake's own import std, from the same
#                       sources, and xclang::std only the C++ standard of
#                       its importers
#   xclang_add_std(<name>)
#                       another such library, for importers compiled with
#                       other language options: they go on it as PUBLIC
#                       options, and reach its importers from there
#   xclang_debug_symbols(<target> [GSYM_ARGS <option>...])
#                       after each link of <target>, its GSYM next to it,
#                       and for a macOS target its dSYM, by the toolchain's
#                       llvm-gsymutil and dsymutil; nothing for an MSVC
#                       target, whose link writes the PDB
#   XCLANG_ROOT         the toolchain's directory
#   XCLANG_THINLTO_CACHE
#                       set: the directory of the linker's ThinLTO cache
#                       for the links of the directory and below (further
#                       down)
#
# clang refuses a module built with other language options (-std, GNU
# extensions, -fno-exceptions, -fno-rtti, ...) than its importer's; macros,
# include paths and optimization may differ. xclang::std requires C++23 of
# its importers, or the CMAKE_CXX_STANDARD it was built with.

# xclang_debug_symbols' step after a link, cmake -P on this file:
# llvm-gsymutil, whose warnings (one per DIE it cannot convert, gigabytes
# for a large program with folded functions) go to <output>.log. One
# thread, as its threads lay the file out differently each run: the same
# DWARF makes the same GSYM, about 1.4 times as slow (GSYM_ARGS
# --num-threads=0, the last, undoes it).
if(CMAKE_SCRIPT_MODE_FILE STREQUAL CMAKE_CURRENT_LIST_FILE)
    string(REPLACE "|" ";" _xclang_args "${XCLANG_GSYM_ARGS}")
    execute_process(
        COMMAND "${XCLANG_GSYMUTIL}" --convert "${XCLANG_GSYM_INPUT}" --out-file "${XCLANG_GSYM_OUTPUT}" --quiet --num-threads=1
            ${_xclang_args}
        OUTPUT_FILE "${XCLANG_GSYM_OUTPUT}.log"
        ERROR_FILE "${XCLANG_GSYM_OUTPUT}.log"
        RESULT_VARIABLE _xclang_result)
    if(NOT _xclang_result EQUAL 0)
        message(FATAL_ERROR "llvm-gsymutil failed (${_xclang_result}), see ${XCLANG_GSYM_OUTPUT}.log")
    endif()
    return()
endif()

if(CMAKE_VERSION VERSION_LESS 3.28)
    set(xclang_FOUND FALSE)
    set(xclang_NOT_FOUND_MESSAGE "xclang needs CMake 3.28 or later, for C++20 modules")
    return()
endif()
cmake_policy(VERSION 3.28...4.3)

get_property(_xclang_languages GLOBAL PROPERTY ENABLED_LANGUAGES)
if(NOT CXX IN_LIST _xclang_languages)
    set(xclang_FOUND FALSE)
    set(xclang_NOT_FOUND_MESSAGE "find_package(xclang) comes after project() or enable_language(CXX)")
    return()
endif()

# The toolchain file's, as the runtimes from source are named after it; else
# the compiler's.
if(NOT XCLANG_ROOT)
    get_filename_component(XCLANG_ROOT "${CMAKE_CXX_COMPILER}" DIRECTORY)
    get_filename_component(XCLANG_ROOT "${XCLANG_ROOT}/.." ABSOLUTE)
endif()

# libc++'s module manifest of the target, from the compiler: the sources of
# std and std.compat, and the directory they include from. For an MSVC
# target, which clang does not report (it looks for a libc++.a): libc++'s
# in the target's directory, or, with -stdlib=platform (or a toolchain before
# 23.1.2.10, without libc++ for MSVC targets), the STL's (modules.json,
# std.ixx), in the toolset of the SDK the config files read; on Windows
# without one, in Visual Studio's, next to the STL's headers clang includes.
# With the runtimes built from source (XCLANG_RUNTIMES=source, an option of
# the toolchain file, runtimes.cmake), their own modules, which include
# their headers.
if(XCLANG_RUNTIMES STREQUAL "source")
    if(NOT XCLANG_RUNTIMES_INSTALL)
        set(xclang_FOUND FALSE)
        set(xclang_NOT_FOUND_MESSAGE "XCLANG_RUNTIMES=source is an option of xclang's toolchain file: "
            "--toolchain ${XCLANG_ROOT}/lib/cmake/xclang/toolchain.cmake")
        return()
    endif()
    set_property(GLOBAL PROPERTY XCLANG_STD_MANIFEST "${XCLANG_RUNTIMES_INSTALL}/lib/libc++.modules.json")
endif()
get_property(_xclang_manifest GLOBAL PROPERTY XCLANG_STD_MANIFEST)
# The -stdlib= of the compiles: -stdlib=platform with XCLANG_STDLIB=platform
# of the toolchain file, an option after the flags; else the last -stdlib=
# of the flags, libc++, the config files', unless one selects the
# platform's (patches/0018).
string(REGEX MATCHALL "-stdlib=[^ ]*" _xclang_stdlib " -stdlib=libc++ ${CMAKE_CXX_FLAGS}")
list(GET _xclang_stdlib -1 _xclang_stdlib)
if(XCLANG_STDLIB STREQUAL "platform")
    set(_xclang_stdlib -stdlib=platform)
endif()
if(NOT _xclang_manifest AND CMAKE_CXX_SIMULATE_ID STREQUAL "MSVC")
    if(CMAKE_CXX_COMPILER_ARCHITECTURE_ID MATCHES "^(ARM64|aarch64)$")
        set(_xclang_arch aarch64)
    else()
        set(_xclang_arch x86_64)
    endif()
    set(_xclang_libcxx "${XCLANG_ROOT}/${_xclang_arch}-pc-windows-msvc/lib/libc++.modules.json")
    if(EXISTS "${_xclang_libcxx}" AND _xclang_stdlib STREQUAL "-stdlib=libc++")
        set(_xclang_manifest "${_xclang_libcxx}")
    else()
        file(GLOB _xclang_manifest "${XCLANG_ROOT}/sdk/windows/VC/Tools/MSVC/*/modules/modules.json")
    endif()
    if(NOT _xclang_manifest AND CMAKE_HOST_WIN32)
        # The search list of clang -v (CMake records none for this compiler).
        set(_xclang_args -E -v -x c++ NUL)
        if(CMAKE_CXX_COMPILER_TARGET)
            list(PREPEND _xclang_args "--target=${CMAKE_CXX_COMPILER_TARGET}")
        endif()
        execute_process(COMMAND "${CMAKE_CXX_COMPILER}" ${_xclang_args} OUTPUT_QUIET ERROR_VARIABLE _xclang_search)
        string(REGEX MATCH "[^\n]*[/\\]VC[/\\]Tools[/\\]MSVC[/\\][^/\\\n]+[/\\]include\n" _xclang_dir "${_xclang_search}")
        string(STRIP "${_xclang_dir}" _xclang_dir)
        file(TO_CMAKE_PATH "${_xclang_dir}" _xclang_dir)
        if(_xclang_dir AND EXISTS "${_xclang_dir}/../modules/modules.json")
            get_filename_component(_xclang_manifest "${_xclang_dir}/../modules/modules.json" ABSOLUTE)
        endif()
    endif()
    if(NOT _xclang_manifest)
        set(xclang_FOUND FALSE)
        set(xclang_NOT_FOUND_MESSAGE
            "no modules.json of Microsoft's STL in ${XCLANG_ROOT}/sdk/windows: fetch the SDK again with this xclang")
        return()
    endif()
    set_property(GLOBAL PROPERTY XCLANG_STD_MANIFEST "${_xclang_manifest}")
elseif(NOT _xclang_manifest)
    # As the build compiles: its target, and its sysroot, where the
    # platform's C++ library of a musl or MinGW target is (CMAKE_SYSROOT),
    # and a macOS target's SDK.
    set(_xclang_args "${_xclang_stdlib}")
    if(CMAKE_CXX_COMPILER_TARGET)
        list(APPEND _xclang_args "--target=${CMAKE_CXX_COMPILER_TARGET}")
    endif()
    if(CMAKE_SYSROOT)
        list(APPEND _xclang_args "--sysroot=${CMAKE_SYSROOT}")
    endif()
    if(APPLE)
        foreach(_xclang_arch IN LISTS CMAKE_OSX_ARCHITECTURES)
            list(APPEND _xclang_args -arch "${_xclang_arch}")
        endforeach()
        if(IS_DIRECTORY "${CMAKE_OSX_SYSROOT}")
            list(APPEND _xclang_args -isysroot "${CMAKE_OSX_SYSROOT}")
        endif()
    endif()
    execute_process(
        COMMAND "${CMAKE_CXX_COMPILER}" ${_xclang_args} -print-library-module-manifest-path
        OUTPUT_VARIABLE _xclang_manifest
        OUTPUT_STRIP_TRAILING_WHITESPACE
        RESULT_VARIABLE _xclang_result)
    if(NOT _xclang_result EQUAL 0 OR NOT EXISTS "${_xclang_manifest}")
        set(xclang_FOUND FALSE)
        if(_xclang_stdlib STREQUAL "-stdlib=libc++")
            set(xclang_NOT_FOUND_MESSAGE
                "${CMAKE_CXX_COMPILER} has no libc++ module manifest (${_xclang_manifest}): is it xclang's clang++?")
        else()
            set(xclang_NOT_FOUND_MESSAGE "the platform's C++ library (${_xclang_stdlib}) has no module manifest "
                "(${_xclang_manifest}) for import std")
        endif()
        return()
    endif()
    file(TO_CMAKE_PATH "${_xclang_manifest}" _xclang_manifest)
    set_property(GLOBAL PROPERTY XCLANG_STD_MANIFEST "${_xclang_manifest}")
endif()

if(NOT COMMAND xclang_add_std)
    # The sources of std and std.compat that the manifest names, with the
    # include directories and options they compile with. Microsoft's are
    # copied into <copies> first.
    function(_xclang_std_sources copies sources_var includes_var options_var)
        get_property(_manifest GLOBAL PROPERTY XCLANG_STD_MANIFEST)
        get_filename_component(_dir "${_manifest}" DIRECTORY)
        file(READ "${_manifest}" _json)
        set(_sources "")
        set(_includes "")
        # The warnings libc++'s own build turns off for them.
        set(_options -Wno-reserved-module-identifier -Wno-reserved-user-defined-literal)
        string(JSON _library ERROR_VARIABLE _none GET "${_json}" library)
        if(_library STREQUAL "microsoft/STL")
            # Microsoft's, {"module-sources": ["std.ixx", ...]}: sources
            # clang takes for C++ by their name only, so copied as .cppm,
            # which include the STL's headers in the module's purview. The
            # copies include <malloc.h> before the module too, with the C
            # headers: for arm64, clang 23 otherwise takes the _alloca of
            # <malloc.h>, included in the purview, for a second declaration.
            # file(READ) gives CRLF lines (MSVC 14.51's std.ixx) as LF.
            string(JSON _count LENGTH "${_json}" module-sources)
            math(EXPR _last "${_count} - 1")
            foreach(_i RANGE ${_last})
                string(JSON _source GET "${_json}" module-sources ${_i})
                get_filename_component(_stem "${_source}" NAME_WLE)
                set(_copy "${copies}/${_stem}.cppm")
                file(READ "${_dir}/${_source}" _text)
                string(REPLACE "\n#include <intrin.h>\n" "\n#include <intrin.h>\n#include <malloc.h>\n" _new "${_text}")
                if(_stem STREQUAL "std" AND _new STREQUAL _text)
                    message(FATAL_ERROR "xclang: ${_dir}/${_source} includes no <intrin.h>, after which the CMake "
                        "package includes <malloc.h> for arm64: a toolset xclang does not know")
                endif()
                set(_text "${_new}")
                set(_old "")
                if(EXISTS "${_copy}")
                    file(READ "${_copy}" _old)
                endif()
                if(NOT _old STREQUAL _text)
                    file(WRITE "${_copy}" "${_text}")
                endif()
                set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${_dir}/${_source}")
                list(APPEND _sources "${_copy}")
            endforeach()
            list(APPEND _options -Wno-include-angled-in-module-purview)
        else()
            string(JSON _count LENGTH "${_json}" modules)
            math(EXPR _last "${_count} - 1")
            foreach(_i RANGE ${_last})
                string(JSON _source GET "${_json}" modules ${_i} source-path)
                get_filename_component(_source "${_dir}/${_source}" ABSOLUTE)
                list(APPEND _sources "${_source}")
                string(JSON _n ERROR_VARIABLE _none LENGTH "${_json}" modules ${_i} local-arguments system-include-directories)
                if(_n)
                    math(EXPR _n "${_n} - 1")
                    foreach(_j RANGE ${_n})
                        string(JSON _include GET "${_json}" modules ${_i} local-arguments system-include-directories ${_j})
                        get_filename_component(_include "${_dir}/${_include}" ABSOLUTE)
                        list(APPEND _includes "${_include}")
                    endforeach()
                endif()
            endforeach()
        endif()
        list(REMOVE_DUPLICATES _includes)
        set(${sources_var} "${_sources}" PARENT_SCOPE)
        set(${includes_var} "${_includes}" PARENT_SCOPE)
        set(${options_var} "${_options}" PARENT_SCOPE)
    endfunction()

    function(xclang_add_std name)
        if(CMAKE_VERSION VERSION_LESS 4.5)
            _xclang_std_sources("${CMAKE_CURRENT_BINARY_DIR}/${name}" _sources _includes _options)
            list(GET _sources 0 _first)
            get_filename_component(_base "${_first}" DIRECTORY)
            add_library(${name} STATIC EXCLUDE_FROM_ALL)
            target_sources(${name} PUBLIC FILE_SET CXX_MODULES BASE_DIRS "${_base}" FILES ${_sources})
            target_include_directories(${name} SYSTEM PRIVATE ${_includes})
            target_compile_options(${name} PRIVATE ${_options})
            set_target_properties(${name} PROPERTIES CXX_SCAN_FOR_MODULES ON)
        else()
            # CMake's std (above): a library of no code, for the options
            # put on it to reach its importers.
            set(_source "${CMAKE_CURRENT_BINARY_DIR}/${name}.cpp")
            if(NOT EXISTS "${_source}")
                file(WRITE "${_source}" "// ${name}: import std is CMake's, for the importers of this library.\n")
            endif()
            add_library(${name} OBJECT EXCLUDE_FROM_ALL "${_source}")
        endif()
        # Importers start from the standard it is built with.
        get_target_property(_standard ${name} CXX_STANDARD)
        if(NOT _standard OR _standard STREQUAL "98" OR _standard LESS 20)
            set(_standard 23)
        endif()
        if(cxx_std_${_standard} IN_LIST CMAKE_CXX_COMPILE_FEATURES)
            target_compile_features(${name} PUBLIC cxx_std_${_standard})
        endif()
    endfunction()

    # xclang::std is made at the end of the directory that first asked for
    # it, from the settings that directory ends with.
    function(_xclang_std)
        if(NOT TARGET xclang_std)
            xclang_add_std(xclang_std)
            add_library(xclang::std ALIAS xclang_std)
        endif()
    endfunction()

    # <file>.gsym, from the program's DWARF; for a macOS target, from its
    # <file>.dSYM, made first by dsymutil from the objects the debug map
    # points into: the link keeps ThinLTO's in <target>.lto for it, as
    # clang keeps them when it compiles and links in one command, and the
    # functions identical code folding merged keep their entries in the
    # debug map (ld64.lld's --keep-icf-stabs), so the dSYM has their names
    # too.
    # dsymutil's classic DWARF linker: the parallel one, LLVM 23's default,
    # writes DWARF 5's line tables (for macOS 15 and later) that atos
    # crashes on. (The Bazel module's dSYM link does the same.)
    function(xclang_debug_symbols target)
        # MSVC targets have CodeView, in the PDB the link writes.
        if(CMAKE_CXX_SIMULATE_ID STREQUAL "MSVC")
            return()
        endif()
        cmake_parse_arguments(PARSE_ARGV 1 _arg "" "" "GSYM_ARGS")
        get_filename_component(_bin "${CMAKE_CXX_COMPILER}" DIRECTORY)
        if(CMAKE_HOST_WIN32)
            set(_exe ".exe")
        endif()
        set(_input "$<TARGET_FILE:${target}>")
        if(APPLE)
            set(_lto "${CMAKE_CURRENT_BINARY_DIR}/${target}.lto")
            file(MAKE_DIRECTORY "${_lto}")
            target_link_options(${target} PRIVATE "LINKER:-object_path_lto,${_lto}")
            # --keep-icf-stabs is ld64.lld's, the config files' linker, which
            # Apple's ld refuses: not when the link's flags (as they are
            # here) or its LINKER_TYPE name another linker, -fuse-ld=ld.
            get_target_property(_kind ${target} TYPE)
            string(REGEX REPLACE "^EXECUTABLE$" "EXE" _kind "${_kind}")
            string(REGEX REPLACE "_LIBRARY$" "" _kind "${_kind}")
            get_target_property(_options ${target} LINK_OPTIONS)
            string(REGEX MATCHALL "(-fuse-ld=|--ld-path=)[^ ;]*" _linkers
                "-fuse-ld=lld ${CMAKE_${_kind}_LINKER_FLAGS} ${_options}")
            list(GET _linkers -1 _linker)
            get_target_property(_linker_type ${target} LINKER_TYPE)
            if(_linker MATCHES "lld$" AND (NOT _linker_type OR _linker_type MATCHES "^(DEFAULT|LLD)$"))
                target_link_options(${target} PRIVATE "LINKER:--keep-icf-stabs")
            endif()
            add_custom_command(TARGET ${target} POST_BUILD
                COMMAND "${_bin}/dsymutil${_exe}" --linker classic "$<TARGET_FILE:${target}>"
                    -o "$<TARGET_FILE:${target}>.dSYM"
                VERBATIM)
            set(_input "$<TARGET_FILE:${target}>.dSYM/Contents/Resources/DWARF/$<TARGET_FILE_NAME:${target}>")
        endif()
        string(REPLACE ";" "|" _args "${_arg_GSYM_ARGS}")
        add_custom_command(TARGET ${target} POST_BUILD
            COMMAND "${CMAKE_COMMAND}" "-DXCLANG_GSYMUTIL=${_bin}/llvm-gsymutil${_exe}" "-DXCLANG_GSYM_INPUT=${_input}"
                "-DXCLANG_GSYM_OUTPUT=$<TARGET_FILE_DIR:${target}>/$<TARGET_FILE_BASE_NAME:${target}>.gsym"
                "-DXCLANG_GSYM_ARGS=${_args}" -P "${CMAKE_CURRENT_FUNCTION_LIST_FILE}"
            VERBATIM)
    endfunction()
endif()

# CMake 4.5 and later build std and std.compat themselves, for every
# target of C++20 or later that scans for modules, once per set of language
# options among their importers: xclang::std then builds none of its own,
# which would be a second std. They build them from the manifest above,
# CMAKE_CXX_STDLIB_MODULES_JSON for the directory that called
# find_package(xclang) and below: clang reports none for an MSVC target or
# for the runtimes from source. For Microsoft's STL, a manifest in libc++'s
# form names the package's copies (_xclang_std_sources).
get_property(_xclang_modules_json GLOBAL PROPERTY _XCLANG_STD_MODULES_JSON)
if(NOT CMAKE_VERSION VERSION_LESS 4.5 AND NOT _xclang_modules_json)
    get_property(_xclang_manifest GLOBAL PROPERTY XCLANG_STD_MANIFEST)
    set(_xclang_modules_json "${_xclang_manifest}")
    file(READ "${_xclang_manifest}" _xclang_json)
    string(JSON _xclang_library ERROR_VARIABLE _xclang_none GET "${_xclang_json}" library)
    if(_xclang_library STREQUAL "microsoft/STL")
        set(_xclang_copies "${CMAKE_CURRENT_BINARY_DIR}/xclang_std")
        _xclang_std_sources("${_xclang_copies}" _xclang_sources _xclang_includes _xclang_options)
        set(_xclang_modules "")
        foreach(_xclang_source IN LISTS _xclang_sources)
            get_filename_component(_xclang_name "${_xclang_source}" NAME_WLE)
            get_filename_component(_xclang_file "${_xclang_source}" NAME)
            list(APPEND _xclang_modules
                "{\"logical-name\": \"${_xclang_name}\", \"source-path\": \"${_xclang_file}\", \"is-std-library\": true}")
        endforeach()
        list(JOIN _xclang_modules ", " _xclang_modules)
        set(_xclang_json "{\"version\": 1, \"revision\": 1, \"modules\": [${_xclang_modules}]}\n")
        set(_xclang_old "")
        if(EXISTS "${_xclang_copies}/modules.json")
            file(READ "${_xclang_copies}/modules.json" _xclang_old)
        endif()
        if(NOT _xclang_old STREQUAL _xclang_json)
            file(WRITE "${_xclang_copies}/modules.json" "${_xclang_json}")
        endif()
        set(_xclang_modules_json "${_xclang_copies}/modules.json")
    endif()
    set_property(GLOBAL PROPERTY _XCLANG_STD_MODULES_JSON "${_xclang_modules_json}")
endif()
# CMake 4.5 builds that std for the host's architecture of macOS, not for
# CMAKE_OSX_ARCHITECTURES: its synthesized targets take the default one,
# _CMAKE_APPLE_ARCHS_DEFAULT. The build's instead.
if(_xclang_modules_json AND APPLE)
    list(LENGTH CMAKE_OSX_ARCHITECTURES _xclang_count)
    if(_xclang_count EQUAL 1)
        set(_CMAKE_APPLE_ARCHS_DEFAULT "${CMAKE_OSX_ARCHITECTURES}")
    endif()
endif()
# CMake found its manifest, or failed to, when it found the compiler (for an
# MSVC target it looks for the STL's only, in the toolset of its headers):
# the package's stands in for both.
if(_xclang_modules_json AND NOT DEFINED CACHE{CMAKE_CXX_STDLIB_MODULES_JSON})
    set(CMAKE_CXX_STDLIB_MODULES_JSON "${_xclang_modules_json}")
    set(CMAKE_CXX_COMPILER_IMPORT_STD_ERROR_MESSAGE "")
endif()

# The linker's ThinLTO cache: with XCLANG_THINLTO_CACHE, an absolute
# directory (or the environment variable of that name at the first
# configure), the links of the directory that called find_package(xclang)
# and of its subdirectories keep the code ThinLTO generates per module there
# and reuse it, so a link of libclang's bitcode after the first takes seconds.
# The directory is made here; the flag is the target's linker's.
if(NOT DEFINED XCLANG_THINLTO_CACHE AND DEFINED ENV{XCLANG_THINLTO_CACHE})
    set(XCLANG_THINLTO_CACHE "$ENV{XCLANG_THINLTO_CACHE}" CACHE PATH "The linker's ThinLTO cache")
endif()
if(XCLANG_THINLTO_CACHE)
    file(TO_CMAKE_PATH "${XCLANG_THINLTO_CACHE}" _xclang_cache)
    if(NOT IS_ABSOLUTE "${_xclang_cache}")
        set(xclang_FOUND FALSE)
        set(xclang_NOT_FOUND_MESSAGE "XCLANG_THINLTO_CACHE is not an absolute path: ${XCLANG_THINLTO_CACHE}")
        return()
    endif()
    file(MAKE_DIRECTORY "${_xclang_cache}")
    if(APPLE)
        # ld64.lld.
        set(_xclang_cache "LINKER:-cache_path_lto,${_xclang_cache}")
    elseif(CMAKE_CXX_SIMULATE_ID STREQUAL "MSVC")
        # lld-link.
        set(_xclang_cache "LINKER:/lldltocache:${_xclang_cache}")
    else()
        # lld for ELF and for COFF (MinGW).
        set(_xclang_cache "LINKER:--thinlto-cache-dir=${_xclang_cache}")
    endif()
    get_directory_property(_xclang_options LINK_OPTIONS)
    if(NOT _xclang_cache IN_LIST _xclang_options)
        add_link_options("${_xclang_cache}")
    endif()
endif()

get_property(_xclang_deferred GLOBAL PROPERTY _XCLANG_STD_DEFERRED)
if(NOT _xclang_deferred)
    set_property(GLOBAL PROPERTY _XCLANG_STD_DEFERRED ON)
    cmake_language(DEFER CALL _xclang_std)
endif()

set(xclang_FOUND TRUE)
