cmake_minimum_required(VERSION 3.22.1)
project("platform_native" LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(
    platform_native
    SHARED
    native_lib.cpp
    anti_debug.cpp
)

find_library(log-lib log)

target_include_directories(platform_native PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
target_link_libraries(platform_native PRIVATE ${log-lib})
