import { useState, useEffect } from 'react';

// Persists a piece of form state to localStorage under `key`, so it
// survives the component unmounting and remounting — e.g. navigating to
// the Profile page and back, which would otherwise wipe out whatever an
// employee had half-typed into the active task's Stage 1/2 form.
//
// This is deliberately plain localStorage, not a backend "drafts" table:
// the data isn't real until it's actually submitted, so there's nothing
// here worth a server round-trip or worth surviving a different browser/
// device. It only needs to survive *this* browser tab's own navigation.
export function usePersistentState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? JSON.parse(raw) : initialValue;
    } catch (e) {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // Ignore quota errors / private-mode restrictions — draft
      // persistence is a nicety on top of the real submit, not something
      // that should ever block or crash the form itself.
    }
  }, [key, value]);

  return [value, setValue];
}

export function clearPersistentState(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    // ignore
  }
}
