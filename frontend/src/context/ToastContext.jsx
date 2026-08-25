import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [text, setText] = useState('');
  const timer = useRef(null);

  const showToast = useCallback((msg) => {
    setText(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(''), 2400);
  }, []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {text && (
        <div className="fixed bottom-5 left-1/2 z-[100] -translate-x-1/2 rounded-xl border border-gray-100 bg-gray-900 px-4 py-2.5 text-sm text-white shadow-lg">
          {text}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
