# ידע טכני — ספריית PDF+OCR

## פתיחת קובץ בודד (4.0.1)
* `openFile()` ב-js/app.js קורא ל-`fs.pickUserFile` (ראשית עם `extensions:['pdf']`, ואם נדחה בגלל פרמטרים — בלי).
* התוצאה נרשמת כרשומת extra עם `lib = {kind:'token', token}` ומפתח `t:<token>` ונפתחת דרך `openExtra`. אינה נשמרת בין הפעלות (persist=false).
* כפתורים: מסך הפתיחה, הדף הראשי, הגדרות ← תיקיות; קיצור Ctrl+O.
* שרשרת פתיחה: `openDoc` ← `resolveSource` ← `fs.resolveFileUrl` לטוקן.

## מזהה ועיצוב (4.0.1)
* מזהה התוסף: com.chadbedera.pdfocrlibrary (נפרד מהצופה com.chadbedera.pdfviewer 3.2.0, שיש בו גרירה/הדבקה/תמונות/DOCX/EPUB/הדפסה).
* חנות אוצריא דוחה תגית „מראה תואם“ אם ב-css יש hex/rgba/font-family/border-radius בפיקסלים מחוץ ל-:root. להשתמש ב-var(--color-*), var(--font-ui), var(--radius-*).

## 5.8.0 — "פתח באמצעות", כלי PDF, גרסת הגשר (20.10.2026)
- **גרסת הגשר:** אחת שאלתי התחיל מספור מחדש ב-1.0.0 (18.10.2026). `B.versionLt` ממפה 1.x/2.x מעל 3.x. `PV.BRIDGE_MIN=1.0.1`, `PV.BRIDGE_OPENWITH_MIN=1.0.2`, `PV.BRIDGE_WRITE_MIN=1.0.0`. קישור ההורדה: Hadabadra/achat-shaalti.
- **"פתח באמצעות":** הגשר (1.0.2, `PdfAssoc.cs`) נרשם ב-HKCU; `OtzariaBridge.exe --open-pdf` כותב לתור ופותח `otzaria://open/plugin/com.chadbedera.pdfviewer`. התוסף שולף `/pdf/inbox/list` ומאשר `/pdf/inbox/ack` (`B.startInbox` — בעלייה, כל 3 שנ' כשהמסך גלוי, וב-`plugin.resumed`). הקובץ נפתח ב-`B.openDiskFile` ומקבל `V.doc.diskPath`, ש-`Fs.diskPath` מחזיר — כך גם "פתיחה בתוכנה אחרת" עובדת.
- **כלי PDF (`js/pdftools.js`):** pdf-lib בתוסף לפעולות עמודים; פעולות מנוע דרך `/pdf/engines` (כל תוכנה מותקנת עם רשימת הפעולות שלה) ו-`/pdf/op/begin|chunk|run|read|end` (עם `engine` לבחירה) בגשר: Ghostscript (גם של PDF24), qpdf, MuPDF, PDFtk, Poppler, LibreOffice, Word (COM). בכל כלי ⚙ מוצגת בחירת "תוכנה במחשב" מבין המתאימות. שמירה: חלון Windows דרך הגשר, אחרת חלון אוצריא, אחרת הורדה. טקסט עברי (מספור/סימן מים) מצויר כתמונה כי לגופני pdf-lib אין עברית.

## 6.4.2 — זהות ספר מהקורא, ספרות ברש״י, חיפוש בחלונית הטקסט
- **זהות הספר באירועי הקורא:** `reader.toolbar_item_clicked` ו-`reader.getCurrentState` שולחים את המזהה היציב בשדה `bookUid` (לא `currentBookUid`), ואת המקור ב-`currentSource`. `currentBookId` של PDF הוא שם הלשונית, ו-`currentId` יכול להיות null (קובץ אישי). `Fs.openBookFile` מנסה לפי הסדר: `bookUid` ← `id`+`type`(+`source`) ← `bookId`+`type`(+`source`), ועובר לניסיון הבא רק ב-not_found / invalid_params.
- **ספרות ברש״י:** `heb_rashi` ו-`heb_rashi_fast` לא אומנו על ספרות (7→ד, 8→ל). במצב רש״י נטען `heb_rashi+heb` (המודל העברי המהיר מובנה ב-`ocr-worker-loader.js`, בלי טעינה נוספת). במדידה על דף רש״י עם ספרות: 63→18 מילים-ספרות שגויות, והטקסט ברש״י בלי שינוי. מעורב עם Windows משתמש ב-`rashi-pure` (רש״י בלבד), כי הסף `RASHI_MIN_CONF` כויל עליו.
- **פלט Tesseract (T23):** `O.OUT_TEXT` לזיהוי טקסט, `O.OUT_WORDS` לשכבת OCR (tesseract.js 5.1.1: `recognize(image, options, output)`).
- **חיפוש בחלונית הטקסט:** `js/textfind.js`; הדגשה ב-CSS Custom Highlight API (`::highlight(pv-tf)`), ובלעדיו — בחירה של התוצאה הנוכחית.

