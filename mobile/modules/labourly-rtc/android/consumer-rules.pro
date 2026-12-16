# Preserve WebRTC Java/JNI bridge and Chromium jni_zero classes under R8/ProGuard minification
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**
-keep class org.jni_zero.** { *; }
-keepclassmembers class org.jni_zero.** { *; }
-dontwarn org.jni_zero.**
-keep class expo.modules.labourlyrtc.** { *; }
