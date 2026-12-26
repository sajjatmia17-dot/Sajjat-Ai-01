package com.sajjat.ai

import android.app.Activity
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.appcompat.app.AlertDialog
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.ZipFile

/**
 * Non-destructive APK resource, signature, and tampering detector for Sajjat Ai.
 *
 * IMPORTANT: Android OS must read resources.arsc at runtime, so hiding it solely
 * via email check is impossible. This verifier detects unauthorized tampering via:
 * 1) SHA-256 verification of resources.arsc inside the installed APK
 * 2) SHA-256 verification of the APK signing certificate (v2/v3 signing)
 * 3) Release build debuggable flag check
 *
 * Note: Never stores secrets or passwords inside the APK.
 */
object SecurityIntegrityVerifier {
    private const val TAG = "SecurityIntegrity"

    data class IntegrityReport(
        val packageName: String,
        val versionName: String,
        val versionCode: Int,
        val isDebugBuild: Boolean,
        val arscPresent: Boolean,
        val actualArscSha256: String,
        val expectedArscSha256: String,
        val arscIntegrityValid: Boolean,
        val actualCertSha256: String,
        val expectedCertSha256: String,
        val signatureValid: Boolean,
        val debuggableFlagTampered: Boolean,
        val issues: List<String>
    ) {
        val isHealthy: Boolean get() = issues.isEmpty()
    }

    private fun isPlaceholder(value: String): Boolean {
        val norm = value.trim().lowercase()
        return norm.isEmpty() ||
            norm.contains("placeholder") ||
            norm.contains("configure_in_ci") ||
            norm.contains("verify_via_ci")
    }

    fun inspect(context: Context): IntegrityReport {
        val pkgName = context.packageName
        val actualArscSha256 = computeResourcesArscSha256(context)
        val expectedArsc = BuildConfig.EXPECTED_RESOURCES_ARSC_SHA256.trim().lowercase()
        val arscPresent = actualArscSha256.isNotEmpty()

        val actualCertSha256 = computeSigningCertificateSha256(context)
        val expectedCert = BuildConfig.EXPECTED_RELEASE_CERT_SHA256.trim().uppercase().replace(":", "")

        val isDebugBuild = BuildConfig.DEBUG
        val hasDebuggableFlag = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        val debuggableFlagTampered = !isDebugBuild && hasDebuggableFlag

        val issues = mutableListOf<String>()

        if (!arscPresent) {
            issues.add("resources.arsc ফাইলটি APK-এর ভেতরে পাওয়া যায়নি বা পড়া যায়নি।")
        }

        val arscIntegrityValid = when {
            !arscPresent -> false
            isPlaceholder(expectedArsc) -> true // Not pinned yet; report-only baseline mode
            else -> actualArscSha256.equals(expectedArsc, ignoreCase = true)
        }
        if (!arscIntegrityValid && arscPresent) {
            issues.add("resources.arsc Integrity Verification ব্যর্থ হয়েছে (SHA-256 অমিল)।")
        }

        val signatureValid = when {
            actualCertSha256.isEmpty() -> false
            isPlaceholder(expectedCert) -> true // Keystore fingerprint not pinned yet
            isDebugBuild -> true // Allow local debug builds
            else -> actualCertSha256.equals(expectedCert, ignoreCase = true)
        }
        if (!signatureValid) {
            issues.add("APK Signature Verification ব্যর্থ হয়েছে (অননুমোদিত সাইনিং সার্টিফিকেট)।")
        }

        if (debuggableFlagTampered) {
            issues.add("Release বিল্ডে অননুমোদিত Debuggable ফ্ল্যাগ শনাক্ত হয়েছে।")
        }

        return IntegrityReport(
            packageName = pkgName,
            versionName = BuildConfig.VERSION_NAME,
            versionCode = BuildConfig.VERSION_CODE,
            isDebugBuild = isDebugBuild,
            arscPresent = arscPresent,
            actualArscSha256 = actualArscSha256,
            expectedArscSha256 = expectedArsc,
            arscIntegrityValid = arscIntegrityValid,
            actualCertSha256 = actualCertSha256,
            expectedCertSha256 = expectedCert,
            signatureValid = signatureValid,
            debuggableFlagTampered = debuggableFlagTampered,
            issues = issues
        )
    }

    fun verifyAndAlert(activity: Activity) {
        Thread {
            val report = try {
                inspect(activity.applicationContext)
            } catch (e: Exception) {
                Log.e(TAG, "Integrity verification error", e)
                return@Thread
            }

            Log.i(
                TAG,
                "Integrity check finished | healthy=${report.isHealthy} | arsc=${report.actualArscSha256.take(12)}... | cert=${report.actualCertSha256.take(12)}..."
            )

            if (!report.isHealthy && !report.isDebugBuild) {
                sendTamperReportAsync(report)
                activity.runOnUiThread {
                    if (!activity.isFinishing && !activity.isDestroyed) {
                        val message = buildString {
                            append("এই APK-এ অননুমোদিত পরিবর্তন (Tampering) শনাক্ত হয়েছে:\n\n")
                            report.issues.forEach { issue ->
                                append("• ").append(issue).append("\n")
                            }
                            append("\nনিরাপত্তার স্বার্থে শুধু অফিসিয়াল Sajjat Ai Release ব্যবহার করুন।")
                        }
                        AlertDialog.Builder(activity)
                            .setTitle("Security Alert — App Integrity")
                            .setMessage(message)
                            .setCancelable(false)
                            .setPositiveButton("অ্যাপ বন্ধ করুন") { _, _ ->
                                activity.finishAffinity()
                            }
                            .show()
                    }
                }
            }
        }.start()
    }

    fun computeResourcesArscSha256(context: Context): String {
        return try {
            val apkPath = context.applicationInfo.sourceDir ?: return ""
            ZipFile(apkPath).use { zip ->
                val entry = zip.getEntry("resources.arsc") ?: return ""
                val digest = MessageDigest.getInstance("SHA-256")
                zip.getInputStream(entry).use { input ->
                    val buffer = ByteArray(8192)
                    var read = input.read(buffer)
                    while (read >= 0) {
                        digest.update(buffer, 0, read)
                        read = input.read(buffer)
                    }
                }
                digest.digest().joinToString("") { "%02x".format(it) }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to hash resources.arsc", e)
            ""
        }
    }

    @Suppress("DEPRECATION")
    fun computeSigningCertificateSha256(context: Context): String {
        return try {
            val pm = context.packageManager
            val certBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val pkgInfo = pm.getPackageInfo(
                    context.packageName,
                    PackageManager.GET_SIGNING_CERTIFICATES
                )
                val signingInfo = pkgInfo.signingInfo ?: return ""
                val signers = if (signingInfo.hasMultipleSigners()) {
                    signingInfo.apkContentsSigners
                } else {
                    signingInfo.signingCertificateHistory
                }
                signers.firstOrNull()?.toByteArray() ?: return ""
            } else {
                val pkgInfo = pm.getPackageInfo(
                    context.packageName,
                    PackageManager.GET_SIGNATURES
                )
                pkgInfo.signatures?.firstOrNull()?.toByteArray() ?: return ""
            }

            val digest = MessageDigest.getInstance("SHA-256").digest(certBytes)
            digest.joinToString("") { "%02X".format(it) }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to inspect signing certificate", e)
            ""
        }
    }

    private fun sendTamperReportAsync(report: IntegrityReport) {
        val endpoint = BuildConfig.INTEGRITY_REPORT_ENDPOINT
        if (!endpoint.startsWith("https://")) return

        try {
            val payload = JSONObject().apply {
                put("packageName", report.packageName)
                put("versionName", report.versionName)
                put("versionCode", report.versionCode)
                put("actualArscSha256", report.actualArscSha256)
                put("expectedArscSha256", report.expectedArscSha256)
                put("actualCertSha256", report.actualCertSha256)
                put("arscIntegrityValid", report.arscIntegrityValid)
                put("signatureValid", report.signatureValid)
                put("debuggableFlagTampered", report.debuggableFlagTampered)
                put("summary", report.issues.joinToString(" | "))
            }

            val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 5000
                readTimeout = 5000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            }

            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }
            conn.responseCode
            conn.disconnect()
        } catch (e: Exception) {
            Log.w(TAG, "Could not send tamper report: ${e.message}")
        }
    }
}
