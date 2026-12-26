# Sajjat Ai — Security, Release Signing & Backup Guide

অনুমোদিত Admin Gmail: **`sajjatmia17@gmail.com`**  
Package Name: **`com.sajjat.ai`**  
Website Origin: **`https://sajjatai-01.netlify.app/`**

---

## ১. বাস্তবতা ও সীমাবদ্ধতা (`resources.arsc` সম্পর্কে স্পষ্ট তথ্য)

- Android Operating System অ্যাপ চালানোর সময় `resources.arsc` ফাইলটি সরাসরি পড়ে। তাই শুধু Gmail চেক দিয়ে কোনো APK-এর ভেতর থেকে `resources.arsc`-কে সম্পূর্ণ লুকিয়ে রাখা সম্ভব নয়।
- এই সিস্টেমটি নিচের বহু-স্তরীয় সুরক্ষা দিয়ে অননুমোদিত পরিবর্তন প্রতিরোধ ও শনাক্ত করে:
  1. **Build-time SHA-256 Integrity Check**: `verifyAndBackupResourcesArsc` Gradle task প্রতিটি Release APK থেকে `resources.arsc` পড়ে SHA-256 hash তৈরি করে, ব্যাকআপ রাখে এবং mismatch হলে build ব্যর্থ করে।
  2. **APK Signature v2/v3 Verification**: Release Keystore দিয়ে সাইন করা APK `apksigner verify --print-certs` দিয়ে যাচাই হয়।
  3. **Runtime Tampering Detection**: `SecurityIntegrityVerifier.kt` অ্যাপ চালু হলে APK-এর Signing Certificate ও `resources.arsc` SHA-256 যাচাই করে, mismatch হলে বাংলায় Security Alert দেখায় এবং সার্ভারে tamper report পাঠায়।
  4. **Server-side Admin Lock**: Backend API শুধু Firebase-verified `sajjatmia17@gmail.com` অ্যাকাউন্টকে policy আপডেট বা audit দেখার অনুমতি দেয়।

---

## ২. GitHub Private Repository ও Branch Protection Setup

1. GitHub-এ প্রজেক্টটিকে **Private Repository** হিসেবে রাখুন।
2. `.github/CODEOWNERS` ফাইলে `@REPLACE_WITH_ADMIN_GITHUB_USERNAME`-এর জায়গায় আপনার (`sajjatmia17@gmail.com` এর সাথে যুক্ত) GitHub username বসান।
3. **Settings → Branches → Add branch protection rule** (`main`):
   - `Require a pull request before merging` চালু করুন।
   - `Require review from Code Owners` চালু করুন।
   - `Require status checks to pass before merging` (`Build, Sign & Verify Integrity`) চালু করুন।
   - `Do not allow bypassing the above settings` চালু করুন।
4. **Settings → Rules → Rulesets** (Tag protection):
   - `v*` tag তৈরি/মোছার অনুমতি শুধু Repository Admin-এ সীমাবদ্ধ করুন।
5. **Settings → Environments → New environment**:
   - নাম দিন: **`production-release`**
   - `Required reviewers`-এ আপনার GitHub অ্যাকাউন্ট যোগ করুন। ফলে `v*` tag push করলেও আপনার অনুমোদন ছাড়া GitHub Release প্রকাশ হবে না।

---

## ৩. Release Keystore তৈরি ও GitHub Secrets

> **সতর্কতা:** কখনোই `.jks` / `.keystore` ফাইল বা পাসওয়ার্ড Source Code বা Git-এ commit করবেন না।

নিজের কম্পিউটারে (যেখানে JDK আছে) Release Keystore তৈরি করুন:

```bash
keytool -genkeypair -v \
  -keystore sajjat-release.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias sajjat-ai-release
```

SHA-256 Fingerprint দেখুন:

```bash
keytool -list -v -keystore sajjat-release.jks -alias sajjat-ai-release
```

Base64-এ কনভার্ট করুন (Linux/macOS):

```bash
base64 -w 0 sajjat-release.jks > keystore.b64.txt
```

এবার **GitHub → Settings → Secrets and variables → Actions**-এ নিচের Secret-গুলো যোগ করুন:

| Secret Name | মান |
| --- | --- |
| `RELEASE_KEYSTORE_BASE64` | `keystore.b64.txt` ফাইলের ভেতরের পুরো string |
| `SIGNING_STORE_PASSWORD` | Keystore তৈরির পাসওয়ার্ড |
| `SIGNING_KEY_ALIAS` | `sajjat-ai-release` |
| `SIGNING_KEY_PASSWORD` | Key alias-এর পাসওয়ার্ড |
| `RELEASE_CERT_SHA256` | *(ঐচ্ছিক, সুপারিশকৃত)* আপনার Keystore-এর SHA-256 fingerprint (colon ছাড়া) |
| `EXPECTED_RESOURCES_ARSC_SHA256` | *(ঐচ্ছিক)* প্রথম verified build-এর পর `resources_arsc_manifest.json` থেকে পাওয়া SHA-256 |

**অফলাইন ব্যাকআপ:** `sajjat-release.jks` ফাইল এবং পাসওয়ার্ড একটি নিরাপদ অফলাইন ড্রাইভ/পাসওয়ার্ড ম্যানেজারে সংরক্ষণ করুন। এই Keystore হারালে Play Store বা পুরোনো ইনস্টল করা অ্যাপে আর update দেওয়া যাবে না।

---

## ৪. Server Admin Passcode সেটআপ (গুরুত্বপূর্ণ)

সোর্স কোড থেকে hardcoded default passcode বাদ দেওয়া হয়েছে।

- App / Server Environment-এ **`ADMIN_PANEL_PASSCODE`** নামে একটি শক্তিশালী পাসওয়ার্ড সেট করুন।
- অথবা প্রথমবার `sajjatmia17@gmail.com` দিয়ে Google Sign-In করার পর `POST /api/admin/bootstrap-passcode` কল করে একবারের জন্য passcode সেট করা যাবে।

---

## ৫. Backup, Verify ও Restore

টার্মিনালে নিচের কমান্ডগুলো ব্যবহার করুন (কোনো secret বা keystore ব্যাকআপে কপি হয় না):

```bash
# নতুন ব্যাকআপ তৈরি (Source + Config + Built APK/AAB/resources.arsc থাকলে সেগুলোও)
bash scripts/backup_and_verify.sh backup manual

# ব্যাকআপের SHA-256 checksum যাচাই
bash scripts/backup_and_verify.sh verify backups/pre-security-20261226T190213Z

# যাচাইকৃত ব্যাকআপ থেকে নিরাপদ restore
bash scripts/backup_and_verify.sh restore backups/<folder-name> --confirm
```

---

## ৬. স্বয়ংক্রিয় Helper Scripts

```bash
# ১) নিজের কম্পিউটারে Release Keystore তৈরি + SHA-256 fingerprint সংগ্রহ + GitHub Secrets আপলোড (gh CLI সহ)
bash scripts/setup_release_keystore_and_secrets.sh --push-github <owner/repo>

# ২) ডাউনলোড করা Signed Release APK ও resources.arsc SHA-256 যাচাই (read-only)
bash scripts/verify_release_apk.sh app-release.apk <RELEASE_CERT_SHA256> <EXPECTED_RESOURCES_ARSC_SHA256>
```

---

## ৭. অতিরিক্ত নিরাপত্তা পরামর্শ (`google-services.json` Audit)

- সম্পূর্ণ কোডবেসে যাচাই করে নিশ্চিত হওয়া গেছে যে কোনো ওয়েব/সার্ভার/Android বিল্ড কোড `public/assets/aistudio/google-services_54d518eb.json` ব্যবহার করে না।
- নিরাপদ বিকল্প হিসেবে **`app/google-services.json`** (byte-for-byte identical, 1078 bytes) তৈরি ও যাচাই করা হয়েছে এবং Android build (`build.gradle.kts` ও GitHub Actions) শুধু সেটিই ব্যবহার করে।
- আপনার অনুমোদন পেলে `public/assets/aistudio/google-services_54d518eb.json` ফাইলটি নিরাপদভাবে সরিয়ে ফেলা যাবে।
- এই কন্টেইনারে `java`/`gradle`/`keytool`/`apksigner` এবং `gh` CLI ইনস্টল নেই; তাই প্রকৃত Release Keystore তৈরি, Signed APK/AAB build এবং signature যাচাই **GitHub Actions** (`ubuntu-latest`) অথবা আপনার স্থানীয় **Android Studio**-তে সম্পন্ন হবে।
