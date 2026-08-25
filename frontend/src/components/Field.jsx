import React from 'react';

export const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none transition-colors focus:border-gray-400';
export const inputErrClass =
  'w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none transition-colors focus:border-red-400';

export function Field({ label, error, required, children }) {
  return (
    <div className="mb-4">
      <label className="mb-1.5 block text-xs font-medium text-gray-500">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
      {/* Always rendered, even with no error, so the field's height never
          changes when validation kicks in — that's what was causing the
          rest of the form to shift when an error appeared. */}
      <div className="mt-1.5 min-h-[16px] text-xs leading-4 text-red-500">{error || '\u00A0'}</div>
    </div>
  );
}
