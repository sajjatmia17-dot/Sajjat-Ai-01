# Sajjat Ai ProGuard / R8 Rules
# Preserves WebView JavaScript Bridge, FCM Service, ScreenShareService, and Security Verifier.
# Note: resources.arsc entries are never stripped (isShrinkResources = false).

-keepattributes *Annotation*
-keepattributes JavascriptInterface
-keepclassmembers class com.sajjat.ai.MainActivity$WebAppInterface {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.sajjat.ai.SecurityIntegrityVerifier { *; }
-keep class com.sajjat.ai.SecurityIntegrityVerifier$** { *; }
-keep class com.sajjat.ai.SajjatMessagingService { *; }
-keep class com.sajjat.ai.ScreenShareService { *; }
-keep class com.google.firebase.messaging.** { *; }
