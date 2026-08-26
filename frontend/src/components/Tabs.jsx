import React from 'react';

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="mb-8 flex gap-6 border-b border-gray-100">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => !t.disabled && onChange(t.key)}
          disabled={t.disabled}
          className={
            '-mb-px border-b-2 pb-3 text-sm font-medium transition-colors ' +
            (t.disabled
              ? 'cursor-not-allowed border-transparent text-gray-300'
              : active === t.key
              ? 'border-gray-900 text-gray-900'
              : 'border-transparent text-gray-400 hover:text-gray-600')
          }
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}