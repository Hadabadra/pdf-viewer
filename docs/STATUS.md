# מצב — ספריית PDF+OCR (עודכן 2026-10-12)

## ⏸ 10.11.2026 — מושהה
- הגרסה בחנות: **5.8.0**. הקוד בטיפול השותף אריה (@arye000001-boop), ולכן בסבב הסיום לא שונה בו קוד.
- הנושאים הפתוחים: docs/HANDOFF-ARYE.md (#1, #2, #80, #82, #84, #85, PR #4). פניות שטופלו: #3, #81, #83.

## נעשה (נדחף ל-main)
* 4.0.1: חזרת "פתיחת קובץ" (fs.pickUserFile): מסך פתיחה, דף ראשי, הגדרות, Ctrl+O.
* מזהה חדש com.chadbedera.pdfocrlibrary — תוסף נפרד מ„צופה PDF+OCR“ 3.2.0 (com.chadbedera.pdfviewer), שנשאר בחנות כי חסרות כאן יכולות: גרירה והדבקה, תמונות/TIFF, DOCX, EPUB, הדפסה.
* css הועבר לטוקנים — ולידציית העיצוב עוברת (0 הערות).
* workflow: נוסף reports-consent: 'true'.

## פרסום (עודכן)
* נוסף screenshots/main.png והקלט screenshots ב-publish.yml. תוסף חדש ממתין לאישור מנהל החנות אחרי הפרסום הראשון.

## היה חסר (נפתר ב-01:00)
* הפרסום הראשון נכשל: נדרש לפחות צילום מסך דרך הקלט screenshots של Otzaria/otzaria-plugin-validator@v1 ב-.github/workflows/publish.yml. יש לבדוק בתיעוד הפעולה את פורמט הקלט, להוסיף צילום (למשל מסך "טעינת תיקייה") ל-docs/screenshots/, לעדכן את ה-workflow ולדחוף ל-main.
* אחרי הצלחה ייווצר GitHub Release v4.0.1 עם קובץ ה-.otzplugin.

## בקשות פיצ׳ר פתוחות

* גרסה מלאה עם כל המודלים מחוץ לחנות, וקישור קבוע אליה מתוך התוסף — [#125](https://github.com/Hadabadra/pdf-viewer/issues/125). דורש שינוי ב-`.github/workflows/publish.yml` (עותק בשם קבוע `pdfviewer-full.otzplugin` ב-Release) לפני שהכפתור בתוסף יכול להצביע עליו. נשאר פתוח (20/12/2026).
* ספרה בודדת בכתב רש״י (למשל ״ושם 6״) עדיין עלולה להיקרא כאות — מ-6.4.2 מודל העברית עוזר לרוב הספרות ([#129](https://github.com/Hadabadra/pdf-viewer/issues/129)). שיפור נוסף דורש אימון מודל רש״י עם ספרות.

* זיהוי כתב יד עברי מדויק עם מודל שמותקן מראש — [#119](https://github.com/Hadabadra/pdf-viewer/issues/119), [#120](https://github.com/Hadabadra/pdf-viewer/issues/120). מודל משקפת (58MB) גדול ממגבלת החנות, ולכן הוא יורד בשימוש הראשון; גרסה ״מלאה״ עם המודל נמצאת ב-Release. נשאר פתוח (16/12/2026).
* עריכת PDF (הוספת טקסט, מחיקה וסידור עמודים) — בקשה מ-[#102](https://github.com/Hadabadra/pdf-viewer/issues/102). טרם נבדקה היתכנות.

## 📥 הצעות מפניות שנסגרו (10/12/2026)
- סימון מקום המילה בעמוד כשעומדים עליה בטקסט המחולץ, כמו באתר עריכת הספרים של אוצריא — [#114](https://github.com/Hadabadra/pdf-viewer/issues/114).
- עריכת PDF — [#103](https://github.com/Hadabadra/pdf-viewer/issues/103).
- פתיחה במחשב מנותק: התווית ״דורש אינטרנט״ נגזרת ב-אוצריא מ-network.enabled במניפסט — אי אפשר להסיר בלי שינוי באוצריא עצמה (ר׳ Hadabadra/madaei-hatanach#668) — [#103](https://github.com/Hadabadra/pdf-viewer/issues/103).
