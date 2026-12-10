#include "native_lib.h"
#include <fstream>
#include <sstream>
#include <cstdlib>
#include <cstring>
#include <unistd.h>
#include <sys/stat.h>
#include <android/log.h>

#define LOG_TAG "PlatformNative"

bool platform_is_debugger_attached() {
    // TracerPid
    std::ifstream status_file("/proc/self/status");
    if (status_file.is_open()) {
        std::string line;
        while (std::getline(status_file, line)) {
            const std::string prefix = "TracerPid:";
            if (line.compare(0, prefix.size(), prefix) == 0) {
                long tracer_pid = std::strtol(line.c_str() + prefix.size(), nullptr, 10);
                if (tracer_pid > 0) return true;
            }
        }
    }
    // Frida / common injectors in maps
    std::ifstream maps("/proc/self/maps");
    if (maps.is_open()) {
        std::string line;
        while (std::getline(maps, line)) {
            if (line.find("frida") != std::string::npos ||
                line.find("xposed") != std::string::npos ||
                line.find("substrate") != std::string::npos) {
                return true;
            }
        }
    }
    return false;
}

bool platform_is_rooted() {
    const char* paths[] = {
        "/system/bin/su", "/system/xbin/su", "/sbin/su",
        "/system/app/Superuser.apk", "/system/app/SuperSU.apk",
        "/data/local/tmp/frida-server",
        nullptr
    };
    for (int i = 0; paths[i]; ++i) {
        struct stat st{};
        if (stat(paths[i], &st) == 0) return true;
    }
    // test-keys build
    std::ifstream build_prop("/system/build.prop");
    if (build_prop.is_open()) {
        std::string line;
        while (std::getline(build_prop, line)) {
            if (line.find("ro.debuggable=1") != std::string::npos) return true;
            if (line.find("test-keys") != std::string::npos) return true;
        }
    }
    return false;
}

bool platform_is_emulator() {
    std::ifstream cpuinfo("/proc/cpuinfo");
    if (cpuinfo.is_open()) {
        std::string line;
        while (std::getline(cpuinfo, line)) {
            if (line.find("goldfish") != std::string::npos ||
                line.find("ranchu") != std::string::npos) {
                return true;
            }
        }
    }
    const char* qemu = getenv("QEMU_AUDIO_DRV");
    if (qemu && strlen(qemu) > 0) return true;
    struct stat st{};
    if (stat("/dev/qemu_pipe", &st) == 0) return true;
    if (stat("/dev/socket/qemud", &st) == 0) return true;
    return false;
}
