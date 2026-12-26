import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipFile

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.google.gms.google-services")
}

// Read integrity configuration strictly from environment variables / Gradle properties.
// Never hardcode keystore passwords or private secrets in source code.
val expectedReleaseCertSha256: String = (
    System.getenv("RELEASE_CERT_SHA256")
        ?: (project.findProperty("RELEASE_CERT_SHA256") as? String)
        ?: "CONFIGURE_IN_CI_OR_KEYSTORE"
).trim().uppercase().replace(":", "")

val expectedResourcesArscSha256: String = (
    System.getenv("EXPECTED_RESOURCES_ARSC_SHA256")
        ?: (project.findProperty("EXPECTED_RESOURCES_ARSC_SHA256") as? String)
        ?: "VERIFY_VIA_CI_MANIFEST"
).trim().lowercase()

val integrityReportEndpoint: String = (
    System.getenv("INTEGRITY_REPORT_ENDPOINT")
        ?: (project.findProperty("INTEGRITY_REPORT_ENDPOINT") as? String)
        ?: "https://sajjatai-01.netlify.app/api/security/tamper-report"
).trim()

val signingStoreFilePath: String? = System.getenv("SIGNING_STORE_FILE")?.takeIf { it.isNotBlank() }
val signingStorePassword: String? = System.getenv("SIGNING_STORE_PASSWORD")?.takeIf { it.isNotBlank() }
val signingKeyAlias: String? = System.getenv("SIGNING_KEY_ALIAS")?.takeIf { it.isNotBlank() }
val signingKeyPassword: String? = System.getenv("SIGNING_KEY_PASSWORD")?.takeIf { it.isNotBlank() }
val hasReleaseSigning =
    signingStoreFilePath != null &&
    signingStorePassword != null &&
    signingKeyAlias != null &&
    signingKeyPassword != null &&
    file(signingStoreFilePath).exists()

android {
    namespace = "com.sajjat.ai"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.sajjat.ai"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "EXPECTED_RELEASE_CERT_SHA256", "\"$expectedReleaseCertSha256\"")
        buildConfigField("String", "EXPECTED_RESOURCES_ARSC_SHA256", "\"$expectedResourcesArscSha256\"")
        buildConfigField("String", "INTEGRITY_REPORT_ENDPOINT", "\"$integrityReportEndpoint\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(signingStoreFilePath!!)
                storePassword = signingStorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        getByName("debug") {
            isMinifyEnabled = false
            isShrinkResources = false
        }
        getByName("release") {
            // Preserve all resources.arsc entries and WebView/Firebase behavior.
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")

    // Firebase BoM and FCM SDK for Native Android Push Notifications
    implementation(platform("com.google.firebase:firebase-bom:33.5.1"))
    implementation("com.google.firebase:firebase-messaging-ktx")
}

// Fail fast if a signed release build is explicitly required without signing secrets.
gradle.taskGraph.whenReady {
    val requiresSignedRelease = hasTask(":app:assembleRelease") || hasTask(":app:bundleRelease")
    val requireSigningEnv = System.getenv("REQUIRE_RELEASE_SIGNING")?.equals("true", ignoreCase = true) == true
    if (requiresSignedRelease && requireSigningEnv && !hasReleaseSigning) {
        throw GradleException(
            "Signed Release build requires SIGNING_STORE_FILE, SIGNING_STORE_PASSWORD, SIGNING_KEY_ALIAS, and SIGNING_KEY_PASSWORD secrets."
        )
    }
}

/**
 * Post-build read-only task: extracts resources.arsc from the built Release APK,
 * computes its SHA-256 hash, saves a clean backup copy + JSON manifest, and
 * verifies it against EXPECTED_RESOURCES_ARSC_SHA256 when configured.
 * Never modifies or deletes any byte inside the APK or resources.arsc.
 */
tasks.register("verifyAndBackupResourcesArsc") {
    group = "security"
    description = "Extracts and hashes resources.arsc from built APK(s) with backup and integrity verification."

    doLast {
        val apkDir = layout.buildDirectory.dir("outputs/apk/release").get().asFile
        val apkFiles = apkDir.listFiles { f -> f.isFile && f.extension == "apk" }?.sortedBy { it.name }.orEmpty()
        if (apkFiles.isEmpty()) {
            logger.lifecycle("[Security] No release APK found yet in ${apkDir.path}; run assembleRelease first.")
            return@doLast
        }

        val securityOutDir = layout.buildDirectory.dir("security").get().asFile
        val backupDir = File(securityOutDir, "backup")
        securityOutDir.mkdirs()
        backupDir.mkdirs()

        val manifestEntries = mutableListOf<String>()

        apkFiles.forEach { apk ->
            ZipFile(apk).use { zip ->
                val arscEntry = zip.getEntry("resources.arsc")
                    ?: throw GradleException("[Security] CRITICAL: resources.arsc missing from ${apk.name}!")

                val digest = MessageDigest.getInstance("SHA-256")
                val backupFile = File(backupDir, "${apk.nameWithoutExtension}-resources.arsc")

                zip.getInputStream(arscEntry).use { input ->
                    backupFile.outputStream().use { output ->
                        val buffer = ByteArray(8192)
                        var read = input.read(buffer)
                        while (read >= 0) {
                            digest.update(buffer, 0, read)
                            output.write(buffer, 0, read)
                            read = input.read(buffer)
                        }
                    }
                }

                val sha256Hex = digest.digest().joinToString("") { "%02x".format(it) }
                val sizeBytes = backupFile.length()
                logger.lifecycle("[Security] ${apk.name} -> resources.arsc SHA-256: $sha256Hex ($sizeBytes bytes)")

                // Enforce hash match when EXPECTED_RESOURCES_ARSC_SHA256 is explicitly configured
                val isPlaceholder = expectedResourcesArscSha256.isBlank() ||
                    expectedResourcesArscSha256.contains("verify_via_ci") ||
                    expectedResourcesArscSha256.contains("placeholder")
                if (!isPlaceholder && !sha256Hex.equals(expectedResourcesArscSha256, ignoreCase = true)) {
                    throw GradleException(
                        "[Security] TAMPER/MISMATCH DETECTED for ${apk.name}! " +
                            "Expected resources.arsc SHA-256=$expectedResourcesArscSha256, got=$sha256Hex"
                    )
                }

                manifestEntries.add(
                    """  { "apk": "${apk.name}", "resourcesArscSha256": "$sha256Hex", "sizeBytes": $sizeBytes }"""
                )
            }
        }

        val shaFile = File(securityOutDir, "resources_arsc_manifest.json")
        shaFile.writeText(
            """
            {
              "packageName": "com.sajjat.ai",
              "versionCode": ${android.defaultConfig.versionCode},
              "versionName": "${android.defaultConfig.versionName}",
              "expectedCertSha256": "$expectedReleaseCertSha256",
              "entries": [
            ${manifestEntries.joinToString(",\n")}
              ]
            }
            """.trimIndent() + "\n"
        )
    }
}
