# تحديث APK من داخل أُفُق

## طريقة العمل

تفتح شاشة **الإصدارات والتحديث** من زر `الإصدارات` داخل تطبيق Android أو من الرابط `#/updates`.

- تقرأ الشاشة `versionCode` و`versionName` من التطبيق الأصلي.
- تجلب أحدث **public GitHub Release** من مستودع `mimr5445-dev/2_3d`.
- لا تنزّل أي ملف عند فتح الشاشة؛ الفحص يعرض المعلومات فقط.
- عند ضغط **تنزيل APK وتثبيت التحديث**، ينزّل المكوّن الأصلي الملف إلى مجلد مؤقت، ويتحقق من حجمه و SHA-256، ثم يفتح شاشة تأكيد تثبيت Android.
- لا يوجد تثبيت صامت. موافقة المستخدم في شاشة نظام Android ضرورية.

## نشر أول تحديث

1. ابنِ نسخة release المحلية بمفتاح release الثابت:

   ```bash
   npm run android:release
   ```

2. احسب SHA-256 للملف:

   ```bash
   sha256sum android/app/build/outputs/apk/release/app-release.apk
   ```

3. أنشئ GitHub Release عامًا ووسمه مثل `v1.0.1`، وارفع الملف بالاسم الحرفي:

   ```text
   ufuq-android-release.apk
   ```

4. ضع السطرين التاليين في **وصف Release**، مع استبدال القيم فعليًا:

   ```text
   UFUQ-VERSION-CODE: 2
   UFUQ-SHA256: <64-character-lowercase-sha256>
   ```

   يجب أن يكون `versionCode` أعلى من `versionCode` المثبت، ويجب زيادة `versionName` عند كل إصدار. لا تستخدم Release مسودة؛ يجب نشره ليظهر في أحدث release.

5. استخدم دائمًا المفتاح release المحلي نفسه. سيرفض Android تحديثًا موقّعًا بمفتاح مختلف ما لم يُلغَ تثبيت التطبيق القديم.

## أمثلة على وصف Release

```text
UFUQ-VERSION-CODE: 2
UFUQ-SHA256: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
```

يمكن أيضًا استخدام `digest` من أصل Asset في GitHub، لكن يجب أن يتطابق مع `UFUQ-SHA256` إن كان موجودًا؛ أي تعارض سيمنع زر التثبيت.

## ملاحظات أمان

- لا تضع GitHub token أو أي credential داخل التطبيق.
- يقبل المكوّن الأصلي روابط `https://github.com/mimr5445-dev/2_3d/releases/download/...` فقط.
- الحد الأقصى للتنزيل 100 MB، ويجب أن يكون SHA-256 صحيحًا قبل فتح شاشة التثبيت.
- التثبيت اليدوي الأول بملف debug مختلف التوقيع قد يتطلب uninstall قبل تثبيت release.
