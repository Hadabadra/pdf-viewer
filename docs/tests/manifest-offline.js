// בדיקת רגרסיה (#102 #103): המניפסט לא מבקש רשת כללית, כדי שהתוסף יעבוד ויישאר ברשימה גם בלי אינטרנט.
const assert = require('assert');
const m = require('../../manifest.json');
assert(!m.permissions.includes('network.access'), 'network.access חוסם התקנה במחשב מנותק');
assert(m.permissions.includes('network.localhost'), 'הגשר המקומי צריך network.localhost');
assert(m.network.allowlist.every((h) => /^(127\.0\.0\.1|localhost)$/.test(h)), 'allowlist צריך להכיל רק כתובות מקומיות');
console.log('manifest-offline: OK');
