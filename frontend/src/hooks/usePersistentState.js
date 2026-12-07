import { useEffect, useState } from 'react';

export function usePersistentState(key, defaultValue, validator = null) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null && (!validator || validator(stored))) {
        return stored;
      }
    } catch {
      // Ignore storage access failures
    }
    return defaultValue;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage write failures
    }
  }, [key, value]);

  return [value, setValue];
}
