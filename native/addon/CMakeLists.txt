cmake_minimum_required(VERSION 3.22)
project(kitdb_native LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Build the rebranded C++ KitDB static library
set(KITDB_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(KITDB_BUILD_BENCHMARKS OFF CACHE BOOL "" FORCE)
set(KITDB_INSTALL OFF CACHE BOOL "" FORCE)
add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../kitdb" "${CMAKE_CURRENT_BINARY_DIR}/kitdb_core")

# Build the Node-API addon shared library (.node)
add_library(kitdb_native SHARED "${CMAKE_CURRENT_SOURCE_DIR}/kitdb_addon.cc")

set_target_properties(kitdb_native PROPERTIES
  PREFIX ""
  SUFFIX ".node"
  OUTPUT_NAME "kitdb_native"
)

target_include_directories(kitdb_native PRIVATE
  "${CMAKE_CURRENT_SOURCE_DIR}/../kitdb/include"
  "${NODE_API_HEADERS_DIR}"
)

target_compile_definitions(kitdb_native PRIVATE
  NODE_GYP_MODULE_NAME=kitdb_native
  NAPI_VERSION=6
)

target_link_libraries(kitdb_native PRIVATE kitdb)

if(WIN32)
  # Link against the generated node_api.lib (from node-api-headers .def)
  if(NODE_API_LIB)
    target_link_libraries(kitdb_native PRIVATE "${NODE_API_LIB}")
  endif()
elseif(APPLE)
  target_link_options(kitdb_native PRIVATE -undefined dynamic_lookup)
endif()
