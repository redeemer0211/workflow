// Applied to every free-text field a user (or an uploaded spreadsheet row)
// can set: full names, employee numbers, task names, Procore numbers,
// usernames, API key labels. Three things, deliberately in this order:
//
// 1. Strip control characters (including null bytes) — never legitimate
//    in any of these fields, and a classic vector for log injection or
//    confusing downstream parsers.
// 2. Strip angle brackets — neutralizes HTML/script injection if this
//    value is ever rendered somewhere that isn't auto-escaped (React
//    escapes by default, but the invite email body is raw HTML built with
//    string concatenation, and future features might render user data
//    into HTML/CSV/PDF too). This is defense-in-depth, not a replacement
//    for proper escaping at the render site.
// 3. Trim and cap length — keeps storage and UI layout sane regardless of
//    what a pasted spreadsheet cell or form field contained.
export function sanitizeText(input, maxLen = 200) {
  if (input === null || input === undefined) return '';
  let s = String(input);
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  s = s.replace(/[<>]/g, '');
  s = s.trim();
  if (s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}

// Usernames get a tighter allowlist than general text, since they're used
// as a lookup key throughout the app — letters, numbers, dot, underscore,
// hyphen only.
export function sanitizeUsername(input, maxLen = 50) {
  const s = sanitizeText(input, maxLen);
  return s.replace(/[^A-Za-z0-9._-]/g, '');
}
