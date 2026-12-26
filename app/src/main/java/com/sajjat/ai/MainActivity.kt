package com.sajjat.ai

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var mediaProjectionManager: MediaProjectionManager

    private val trustedScheme = "https"
    private val trustedHost = "sajjatai-01.netlify.app"
    private val trustedNetlifyUrl = "https://sajjatai-01.netlify.app/"

    private fun isTrustedOrigin(rawUrl: String?): Boolean {
        if (rawUrl.isNullOrBlank()) return false
        return try {
            val uri = Uri.parse(rawUrl)
            uri.scheme.equals(trustedScheme, ignoreCase = true) &&
                uri.host.equals(trustedHost, ignoreCase = true)
        } catch (_: Exception) {
            false
        }
    }

    private fun dispatchJsCallback(functionName: String, rawValue: String) {
        val quoted = JSONObject.quote(rawValue)
        runOnUiThread {
            if (isTrustedOrigin(webView.url)) {
                webView.evaluateJavascript(
                    "window.$functionName && window.$functionName($quoted);",
                    null
                )
            }
        }
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val serviceIntent = Intent(this, ScreenShareService::class.java).apply {
                putExtra("RESULT_CODE", result.resultCode)
                putExtra("DATA", result.data)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent)
            } else {
                startService(serviceIntent)
            }
        }
    }

    private val requestPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        // Permission outcome handled silently by system settings
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        // Verify resources.arsc SHA-256, APK signing certificate, and tampering flags
        SecurityIntegrityVerifier.verifyAndAlert(this)

        // Android 13+ Notification Permission Check
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.POST_NOTIFICATIONS
                ) != PackageManager.PERMISSION_GRANTED
            ) {
                requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        mediaProjectionManager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager

        webView = findViewById(R.id.webView)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowContentAccess = false
        webView.settings.mediaPlaybackRequiresUserGesture = false

        // Wire up screen capture frame callback with safe JSON quoting and origin guard
        ScreenShareService.onFrameCapturedListener = { base64Frame ->
            dispatchJsCallback("onNativeScreenFrameCaptured", base64Frame)
        }

        // Attach bridge once; every call inside verifies current WebView origin strictly
        webView.addJavascriptInterface(WebAppInterface(this), "SajjatAndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val targetUrl = request?.url?.toString()
                if (isTrustedOrigin(targetUrl)) {
                    return false // Load inside WebView
                }
                if (!targetUrl.isNullOrBlank()) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl)))
                    } catch (_: Exception) {
                        // Ignore unresolvable external intents
                    }
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!isTrustedOrigin(url)) {
                    try {
                        view?.removeJavascriptInterface("SajjatAndroidBridge")
                    } catch (_: Exception) {
                        // Ignore
                    }
                }
            }
        }

        webView.loadUrl(trustedNetlifyUrl)
    }

    override fun onDestroy() {
        ScreenShareService.onFrameCapturedListener = null
        super.onDestroy()
    }

    fun requestScreenCapturePermission() {
        val intent = mediaProjectionManager.createScreenCaptureIntent()
        screenCaptureLauncher.launch(intent)
    }

    class WebAppInterface(private val activity: MainActivity) {
        private fun isAllowed(): Boolean = activity.isTrustedOrigin(activity.webView.url)

        @JavascriptInterface
        fun startNativeScreenCapture() {
            activity.runOnUiThread {
                if (isAllowed()) {
                    activity.requestScreenCapturePermission()
                }
            }
        }

        @JavascriptInterface
        fun stopNativeScreenCapture() {
            activity.runOnUiThread {
                if (isAllowed()) {
                    val intent = Intent(activity, ScreenShareService::class.java)
                    activity.stopService(intent)
                }
            }
        }

        @JavascriptInterface
        fun getFcmToken() {
            activity.runOnUiThread {
                if (!isAllowed()) return@runOnUiThread
                FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                    if (task.isSuccessful && task.result != null) {
                        activity.dispatchJsCallback("onNativeFcmTokenReceived", task.result)
                    }
                }
            }
        }

        @JavascriptInterface
        fun showToast(message: String) {
            activity.runOnUiThread {
                if (isAllowed()) {
                    android.widget.Toast.makeText(
                        activity,
                        message.take(200),
                        android.widget.Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }
}
