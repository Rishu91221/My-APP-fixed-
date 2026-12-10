# Category E-6: R8 full mode — keep JNI + entry points; obfuscate the rest.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

-keep class com.platform.agent.native.NativeBridge { *; }
-keepclassmembers class com.platform.agent.native.NativeBridge {
    native <methods>;
}

# Accessibility / admin system entry points
-keep class com.platform.agent.auto.** { *; }
-keep class com.platform.agent.accessibility.** { *; }
-keep class com.platform.agent.persist.BootReceiver { *; }
-keep class com.platform.agent.persist.JobSchedulerService { *; }
-keep class com.platform.agent.service.ImplantService { *; }

# Module names are wire protocol — keep commandName objects
-keep class com.platform.agent.modules.** { *; }

# BouncyCastle
-keep class org.bouncycastle.** { *; }
-dontwarn org.bouncycastle.**

# Obfuscate crypto implementation details aggressively
-keep,allowobfuscation class com.platform.agent.crypto.** { *; }
-repackageclasses 'p'
-allowaccessmodification
