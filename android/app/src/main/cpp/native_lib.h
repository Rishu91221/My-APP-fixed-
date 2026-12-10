#ifndef PLATFORM_NATIVE_LIB_H
#define PLATFORM_NATIVE_LIB_H

#include <jni.h>
#include <cstdint>
#include <cstddef>
#include <string>

#ifdef __cplusplus
extern "C" {
#endif

uint32_t platform_crc32(const uint8_t* data, size_t len);
std::string platform_fnv1a_hex(const std::string& input);
bool platform_is_debugger_attached();
bool platform_is_rooted();
bool platform_is_emulator();

JNIEXPORT jstring JNICALL
Java_com_platform_agent_native_NativeBridge_nativeEchoHash(JNIEnv* env, jclass clazz, jstring input);

JNIEXPORT jint JNICALL
Java_com_platform_agent_native_NativeBridge_nativeChecksum32(JNIEnv* env, jclass clazz, jbyteArray data);

JNIEXPORT jboolean JNICALL
Java_com_platform_agent_native_NativeBridge_nativeIsDebuggerAttached(JNIEnv* env, jclass clazz);

JNIEXPORT jboolean JNICALL
Java_com_platform_agent_native_NativeBridge_nativeIsRooted(JNIEnv* env, jclass clazz);

JNIEXPORT jboolean JNICALL
Java_com_platform_agent_native_NativeBridge_nativeIsEmulator(JNIEnv* env, jclass clazz);

#ifdef __cplusplus
}
#endif

#endif
