#include "native_lib.h"
#include <android/log.h>
#include <cstdio>
#include <vector>

#define LOG_TAG "PlatformNative"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)

uint32_t platform_crc32(const uint8_t* data, size_t len) {
    uint32_t crc = 0xFFFFFFFFu;
    for (size_t i = 0; i < len; ++i) {
        crc ^= static_cast<uint32_t>(data[i]);
        for (int bit = 0; bit < 8; ++bit) {
            uint32_t mask = -(crc & 1u);
            crc = (crc >> 1) ^ (0xEDB88320u & mask);
        }
    }
    return ~crc;
}

std::string platform_fnv1a_hex(const std::string& input) {
    uint64_t hash = 14695981039346656037ULL;
    const uint64_t prime = 1099511628211ULL;
    for (unsigned char c : input) {
        hash ^= static_cast<uint64_t>(c);
        hash *= prime;
    }
    char buf[17];
    std::snprintf(buf, sizeof(buf), "%016llx", static_cast<unsigned long long>(hash));
    return std::string(buf);
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_platform_agent_native_NativeBridge_nativeEchoHash(
    JNIEnv* env,
    jclass /* clazz */,
    jstring input
) {
    if (input == nullptr) {
        return env->NewStringUTF("0000000000000000");
    }
    const char* chars = env->GetStringUTFChars(input, nullptr);
    std::string str(chars ? chars : "");
    if (chars != nullptr) {
        env->ReleaseStringUTFChars(input, chars);
    }
    std::string digest = platform_fnv1a_hex(str);
    LOGI("Computed native digest for input length %zu", str.size());
    return env->NewStringUTF(digest.c_str());
}

extern "C" JNIEXPORT jint JNICALL
Java_com_platform_agent_native_NativeBridge_nativeChecksum32(
    JNIEnv* env,
    jclass /* clazz */,
    jbyteArray data
) {
    if (data == nullptr) {
        return -1;
    }
    jsize len = env->GetArrayLength(data);
    if (len <= 0) {
        return 0;
    }
    std::vector<uint8_t> buffer(static_cast<size_t>(len));
    env->GetByteArrayRegion(data, 0, len, reinterpret_cast<jbyte*>(buffer.data()));
    uint32_t crc = platform_crc32(buffer.data(), buffer.size());
    return static_cast<jint>(crc);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_platform_agent_native_NativeBridge_nativeIsDebuggerAttached(JNIEnv*, jclass) {
    return platform_is_debugger_attached() ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_platform_agent_native_NativeBridge_nativeIsRooted(JNIEnv*, jclass) {
    return platform_is_rooted() ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_platform_agent_native_NativeBridge_nativeIsEmulator(JNIEnv*, jclass) {
    return platform_is_emulator() ? JNI_TRUE : JNI_FALSE;
}
