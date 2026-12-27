# Sajjat Ai — Android মোবাইল ও Chrome Browser দিয়ে সম্পূর্ণ Release Security গাইড

কোনো কম্পিউটার বা ল্যাপটপ ছাড়াই শুধু **Android মোবাইল + Chrome Browser** ব্যবহার করে নিরাপদভাবে Release Keystore তৈরি, Signed Release APK/AAB Build, Signature v2/v3 ও `resources.arsc` SHA-256 যাচাই এবং Artifact ডাউনলোড করার ধাপ নিচে দেওয়া হলো।

> **গুরুত্বপূর্ণ নিরাপত্তা নিয়ম:** কখনোই কোনো Password, Keystore, Private Key বা `ADMIN_PANEL_PASSCODE` চ্যাটে, WhatsApp-এ বা Git Repository-তে লিখবেন না। সব Secret শুধু GitHub / Netlify / App Settings-এর **Secrets** সেকশনে দেবেন।

---

## ধাপ ১: GitHub-এ Private Repository ও Sync (Mobile Chrome)

1. Chrome-এ **github.com** খুলুন এবং লগইন করুন (`sajjatmia17@gmail.com` অ্যাকাউন্ট)।
2. এই অ্যাপের চ্যাটে থাকা **GitHub** বাটন দিয়ে প্রজেক্টটি আপনার **Private Repository**-তে sync করুন।
3. Chrome-এর ডান উপরের `⋮` মেনু থেকে প্রয়োজনে **Desktop site** চালু করে কাজ করতে পারেন।

---

## ধাপ ২: `.github/CODEOWNERS` ও Protection চালু (ঐচ্ছিক, সুপারিশকৃত)

1. GitHub-এ `.github/CODEOWNERS` ফাইল খুলে পেন্সিল (Edit) আইকনে ট্যাপ করুন।
2. `@REPLACE_WITH_ADMIN_GITHUB_USERNAME`-এর জায়গায় আপনার GitHub username বসান ও Commit করুন।
3. **Settings → Branches → Add branch protection rule**:
   - Branch name pattern: `main`
   - `Require a pull request before merging` এবং `Require review from Code Owners` চালু করুন।
4. **Settings → Environments → New environment**:
   - নাম দিন: **`production-release`**
   - `Required reviewers`-এ নিজের GitHub অ্যাকাউন্ট যোগ করুন।

---

## ধাপ ৩: এককালীন Cloud Release Keystore তৈরি (কম্পিউটার ছাড়াই!)

আমাদের একটি মাত্র Workflow (`.github/workflows/build_apk.yml`) এখন Cloud-এ নিরাপদভাবে আপনার Release Keystore তৈরি করে সরাসরি GitHub Secrets-এ সেভ করতে পারে।

### ৩.১) একটি অস্থায়ী Fine-grained Token তৈরি করুন
1. Chrome-এ GitHub প্রোফাইল ছবি → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**।
2. **Repository access**: `Only select repositories` → আপনার Private `Sajjat Ai` repo নির্বাচন করুন।
3. **Permissions → Repository permissions → Secrets**: **`Read and write`** সেট করুন। (অন্য কোনো permission লাগবে না।)
4. **Expiration**: `7 days` দিন।
5. **Generate token** করে token-টি কপি করুন।

### ৩.২) GitHub Actions Secrets যোগ করুন
আপনার Repository-তে যান: **Settings → Secrets and variables → Actions → New repository secret**

নিচের ৪টি Secret যোগ করুন:

| Secret Name | কী দেবেন |
| --- | --- |
| `SIGNING_STORE_PASSWORD` | শক্তিশালী পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর; নোট/পাসওয়ার্ড ম্যানেজারে সেভ রাখুন) |
| `SIGNING_KEY_ALIAS` | যেমন: `sajjat-ai-release` |
| `SIGNING_KEY_PASSWORD` | শক্তিশালী পাসওয়ার্ড (Store Password-এর সমানও রাখতে পারেন) |
| `KEYSTORE_SECRET_WRITER_TOKEN` | ধাপ ৩.১-এ তৈরি করা অস্থায়ী token |

### ৩.৩) Mobile থেকে Keystore Generator চালান
1. Repository-র **Actions** ট্যাবে যান।
2. বাম পাশে **Secure Build Android APK & AAB** নির্বাচন করুন।
3. **Run workflow** ট্যাপ করুন।
4. **`action`** dropdown থেকে **`generate_keystore`** নির্বাচন করে সবুজ **Run workflow** বাটনে ট্যাপ করুন।
5. কাজ শেষ হলে (প্রায় ১ মিনিট):
   - আপনার **`RELEASE_KEYSTORE_BASE64`** এবং **`RELEASE_CERT_SHA256`** স্বয়ংক্রিয়ভাবে GitHub Secrets-এ সেভ হয়ে যাবে!
   - কোনো unencrypted Keystore repo-তে বা log-এ থাকবে না।
6. **সর্বনিম্ন নিরাপত্তা ব্যাকআপ (খুব গুরুত্বপূর্ণ!):**
   - সম্পন্ন হওয়া Workflow run-এর নিচে **Artifacts** সেকশন থেকে **`sajjat-ai-encrypted-keystore-backup`** ডাউনলোড করে আপনার Google Drive বা নিরাপদ ফোল্ডারে রাখুন (৭ দিন পর এটি স্বয়ংক্রিয়ভাবে মুছে যাবে; এটি আপনার `SIGNING_STORE_PASSWORD` দিয়ে AES-256 encrypted)।
7. **Token মুছে ফেলুন (অবশ্যই করবেন!):**
   - **Settings → Secrets and variables → Actions** থেকে **`KEYSTORE_SECRET_WRITER_TOKEN`** মুছে ফেলুন।
   - **Developer settings → Fine-grained tokens** থেকে ওই অস্থায়ী token-টি **Delete / Revoke** করুন।

> **নোট:** ভবিষ্যতে কখনো আবার `generate_keystore` চালালেও সেটি পুরোনো `RELEASE_KEYSTORE_BASE64` overwrite করবে না—যাতে আপনার অ্যাপের আপডেট করার ক্ষমতা সুরক্ষিত থাকে।

---

## ধাপ ৪: Mobile Chrome থেকেই Signed Release APK ও AAB Build

দুটি উপায়ে করতে পারবেন:

### উপায় A — Workflow Button দিয়ে:
1. Repository → **Actions → Secure Build Android APK & AAB → Run workflow**।
2. **`action`**: **`build_release`** রেখে সবুজ **Run workflow** ট্যাপ করুন।

### উপায় B — Release Tag তৈরি করে (GitHub Release সহ):
1. Repository-র **Releases** → **Create a new release** → **Choose a tag**-এ লিখুন `v1.0` → **Create new tag: v1.0**।
2. **Publish release** / Tag push হলেই Workflow স্বয়ংক্রিয়ভাবে চালু হবে।
3. `production-release` environment চালু থাকলে আপনার মোবাইলে আসা **Review deployments** বাটনে ট্যাপ করে **Approve** করুন।

**Build শেষে যা স্বয়ংক্রিয়ভাবে যাচাই হবে:**
- JDK 17 ও Gradle 8.9 দিয়ে `assembleRelease`, `bundleRelease`, `verifyAndBackupResourcesArsc`
- **APK Signature Scheme v2 = true** এবং **v3 = true** (`apksigner`)
- APK signer SHA-256 certificate আপনার Keystore-এর সাথে হুবহু মিলেছে কিনা
- `resources.arsc` SHA-256 hash তৈরি, ব্যাকআপ এবং `EXPECTED_RESOURCES_ARSC_SHA256` সেট করা থাকলে mismatch পরীক্ষা

**Signing Secrets না থাকলে কী হবে?**
Build সাথে সাথে বন্ধ হয়ে যাবে এবং Summary পেজে কোন কোন Secret বাকি আছে তার স্পষ্ট তালিকা দেখাবে—কখনোই unsigned APK তৈরি করবে না।

---

## ধাপ ৫: APK, AAB ও Security Manifest ডাউনলোড

1. Workflow run সম্পন্ন হলে (সবুজ টিক চিহ্ন) রান-টি খুলুন।
2. **Summary** পেজে দেখুন:
   - `APK Signature v2: true`
   - `APK Signature v3: true`
   - `Release Cert SHA-256`
3. নিচে **Artifacts** সেকশন থেকে ডাউনলোড করুন (৯০ দিন সংরক্ষিত থাকে):
   - **`sajjat-ai-release-artifacts`** → Signed Release APK ও AAB
   - **`sajjat-ai-security-backups`** → `build_security_manifest.json`, `resources_arsc_manifest.json`, `SHA256SUMS.txt`, `resources-arsc-backup`, এবং `source-backup.tar.gz`
4. প্রথম যাচাইকৃত build-এর পর চাইলে `resources_arsc_manifest.json`-এর SHA-256 মানটি GitHub Secrets-এ **`EXPECTED_RESOURCES_ARSC_SHA256`** নামে pin করতে পারেন (নতুন version-এ নতুন UI/resource বদলালে নতুন hash আপডেট করতে হবে)।

---

## ধাপ ৬: Server ও Web নিরাপত্তা বজায় রাখা

- **`ADMIN_PANEL_PASSCODE`**: কখনোই কোডে বা চ্যাটে লিখবেন না। App **Settings → Secrets** এবং **Netlify Site Settings → Environment variables**-এ শক্তিশালী পাসকোড সেট করুন।
- **Firebase Config**: Android build শুধু `app/google-services.json` ব্যবহার করে। `public/assets/aistudio/google-services_54d518eb.json` অন্য কোথাও ব্যবহৃত হয় না।
- **Database Rules**: শুধু verified `sajjatmia17@gmail.com` অ্যাকাউন্টই Admin অ্যাক্সেস পায়।
