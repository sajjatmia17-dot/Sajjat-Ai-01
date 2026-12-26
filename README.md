# Sajjat Ai — Complete Android App, FCM Push & Gemini AI Live Screen Analysis Guide

এই প্রজেক্টটি **Sajjat Ai** (`https://sajjatai-01.netlify.app/`) ওয়েবসাইটের জন্য একটি সম্পূর্ণ, প্রোডাকশন-রেডি এবং ভবিষ্যতে সহজে আপডেটযোগ্য Native Android Wrapper Project। এতে রয়েছে **Firebase Cloud Messaging (FCM)** এবং **Gemini AI Live Screen Analysis** ব্যবস্থা।

---

## ১. প্রজেক্ট কাঠামো (Project Directory Structure)

```text
Sajjat-Ai-Android-New/
├── .github/
│   └── workflows/
│       └── build_apk.yml       (GitHub Actions অটোমেটিক APK & AAB বিল্ড এবং রিলিজ পাইপলাইন)
├── app/
│   ├── build.gradle.kts        (অ্যাপ লেভেল গ্র্যাডেল, SDK 35 ও সাইনিং কনফিগারেশন)
│   ├── google-services.json    (Firebase কনফিগারেশন ফাইল)
│   └── src/
│       └── main/
│           ├── AndroidManifest.xml (পারমিশন, WebView ও সার্ভিস ডিক্লারেশন)
│           ├── java/
│           │   └── com/
│           │       └── sajjat/
│           │           └── ai/
│           │               ├── MainActivity.kt           (WebView, URL Whitelisting & JS Bridge)
│           │               ├── ScreenShareService.kt     (MediaProjection Live Screen Share & Frame Extractor)
│           │               └── SajjatMessagingService.kt (Firebase Cloud Messaging Background Service)
│           └── res/
│               └── layout/
│                   └── activity_main.xml (ফুল-স্ক্রিন WebView লেআউট)
├── build.gradle.kts            (রুট গ্র্যাডেল ফাইল)
├── settings.gradle.kts         (প্রজেক্ট সেটিংস ও রিপোজিটরি ম্যানেজমেন্ট)
├── gradle.properties           (JVM ও AndroidX প্রপার্টিজ)
└── README.md                   (এই ডকুমেন্টেশন)
```

---

## ২. Future Update System & Version Management (Play Store Ready)

ভবিষ্যতে অ্যাপ আপডেট এবং Google Play Store-এ প্রকাশের জন্য:
1. **Version Code & Version Name (`app/build.gradle.kts`)**:
   - `versionCode = 1` (প্রতিটি নতুন আপডেটে ১ করে বাড়াতে হবে, যেমন: `2`, `3`)
   - `versionName = "1.0"` (ইউজারদের দেখানোর জন্য, যেমন: `"1.1"`, `"2.0"`)
2. **GitHub Actions দিয়ে APK ও AAB Build**:
   - প্রজেক্টে নতুন ট্যাগ পুশ করলেই (`git tag v1.1 && git push origin v1.1`), GitHub Actions স্বয়ংক্রিয়ভাবে Debug APK এবং Release AAB (`.aab` - Play Store আপলোড ফরম্যাট) তৈরি করে **GitHub Releases**-এ আপলোড করে দেবে।

---

## ৩. Firebase Cloud Messaging (FCM) Integration

- **Token Registration**: অ্যান্ড্রয়েড নেটিভ সার্ভিস ব্যবহারকারী যখন অ্যাপে লগইন করেন, তখন FCM Device Token স্বয়ংক্রিয়ভাবে জেনারেট হয়ে Firebase Realtime Database-এ (`users/{uid}/fcm_tokens/`) সংরক্ষিত হয়।
- **Admin Push Notifications**: অ্যাডমিন প্যানেল থেকে ট্রিগার করলে Firebase Admin SDK (Server-side) বা ব্যাকএন্ড API-এর মাধ্যমে ইউজারের মোবাইলের নোটিফিকেশন বারে সরাসরি পুশ নোটিফিকেশন চলে আসে। কোনো সার্ভিস অ্যাকাউন্ট বা সিক্রেট কি সোর্স কোডে প্রকাশ করা হয়নি।

---

## ৪. Gemini AI Live Screen Analysis (MediaProjection + ImageReader)

- **Live Screen Capture**: `MediaProjection` API এবং Foreground Service-এর মাধ্যমে ইউজারের স্পষ্ট অনুমতি নিয়ে স্ক্রিন ফ্রেম ক্যাপচার করা হয়।
- **Frame Extraction & Compression**: `ImageReader` দিয়ে স্ক্রিনের ফ্রেম বিটম্যাপ আকারে সংগ্রহ করে কমপ্রেস করা হয় (যা Gemini Free Tier রেট লিমিট বজায় রাখে)।
- **AI Analysis**: ক্যাপচারকৃত ফ্রেম বেসড অন বেস64 এনকোডিং WebView-এর মাধ্যমে Sajjat Ai চ্যাট ইন্টারফেসে পাঠানো হয়, যেখানে Gemini Developer API (Free Tier) ছবি ও প্রশ্ন বিশ্লেষণ করে তাৎক্ষণিক উত্তর দেয়।
- **Controls**: ব্যবহারকারী যেকোনো সময় Start, Pause বা Stop করতে পারেন। ইউজারের অনুমতি ছাড়া কখনো স্ক্রিন ক্যাপচার করা হয় না।
