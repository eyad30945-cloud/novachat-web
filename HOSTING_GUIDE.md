# نشر نسخة الويب المستقلة من NovaChat على رابط مستقل (Chrome / PWA)

هذه النسخة في مجلد `web/` تعمل **بدون أي أدوات بناء (Static HTML/CSS/JS)** وتتصل مباشرةً بنفس مشروع Firebase وقاعدة بيانات Firestore والتشفير `AES-256-GCM` المستخدم في تطبيق **NovaChat** على أندرويد.

## الخطوة 1: إنشاء مستودع عام مستقل (`novachat-web`)
> **تنبيه مهم:** اترك مستودع التطبيق الأساسي `novachat` **Private** كما هو، ولا تحوّله إلى Public.

1. افتح GitHub → اضغط علامة `+` → **New repository**.
2. الاسم: `novachat-web`
3. اختر **Public**.
4. اضغط **Create repository**.

## الخطوة 2: رفع ملفات مجلد `web/`
ارفع جميع الملفات الموجودة داخل `web/` إلى جذر المستودع `novachat-web`:
- `index.html`
- `invite.html` *(صفحة فتح الدعوة تلقائياً داخل التطبيق أو تنزيل ملف APK مباشرة)*
- `styles.css`
- `app.js`
- `modals.js`
- `ui-helpers.js`
- `firebase-service.js`
- `firebase-config.js`
- `crypto.js`
- `qr.js`
- `i18n.js`
- `manifest.json`
- `sw.js`
- `icon-512.png`

> **لتفعيل زر التحميل المباشر للـ APK:** داخل مستودع `novachat-web` افتح **Releases → Create a new release** وارفع ملف `NovaChat-release.apk` (بنفس الاسم) حتى يعمل الرابط `https://github.com/eyad30945-cloud/novachat-web/releases/latest/download/NovaChat-release.apk` تلقائياً.

*(يمكنك رفعها مباشرة من المتصفح عبر **Add file → Upload files**.)*

## الخطوة 3: تفعيل GitHub Pages
1. داخل مستودع `novachat-web` افتح **Settings → Pages**.
2. تحت **Build and deployment → Source** اختر **Deploy from a branch**.
3. اختر الفرع **`main`** والمجلد **`/ (root)`** ثم اضغط **Save**.
4. بعد دقيقة سيظهر رابطك المستقل:
   `https://eyad30945-cloud.github.io/novachat-web/`

يمكنك فتحه في Chrome على أي جهاز أو تثبيته كتطبيق (**Install app / Add to Home Screen**).

## الخطوة 4: تفعيل تسجيل الدخول عبر Google (مرة واحدة فقط)
- تسجيل الدخول **بالبريد الإلكتروني وكلمة المرور** يعمل فورًا.
- لتفعيل زر **المتابعة باستخدام Google** على الرابط المستقل:
  1. افتح **Firebase Console** → مشروع **`gen-lang-client-0840809948`**.
  2. اذهب إلى **Authentication → Settings → Authorized domains**.
  3. اضغط **Add domain** وأضف: `eyad30945-cloud.github.io` ثم احفظ.

## ملاحظات مهمة
- **مساعد Nova AI:** لأسباب أمنية لا نضع أي مفاتيح API داخل ملفات الويب. لتفعيله لاحقًا، انشر `cloud-ai-proxy` وضع رابطه داخل `aiProxyBaseUrl` في `web/firebase-config.js`.
- **المكالمات:** سجل المكالمات متصل بحسابك، أما المكالمات الصوتية/المرئية المباشرة فتعمل من تطبيق أندرويد (تحتاج خادم TURN/WebRTC مخصص في النسخة الثابتة).
- **أمان البيانات:** لا توجد أي مفاتيح سرية داخل مجلد `web/`. جميع القراءات والكتابات محمية بقواعد `firestore.rules` و`storage.rules`.
