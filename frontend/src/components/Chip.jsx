import React from 'react';

const chipStyles = {
  assigned: { dot: 'bg-blue-500', text: 'text-blue-700' },
  in_progress: { dot: 'bg-amber-500', text: 'text-amber-700' },
  pending_approval: { dot: 'bg-violet-500', text: 'text-violet-700' },
  approved: { dot: 'bg-blue-500', text: 'text-blue-700' },
  completed: { dot: 'bg-emerald-500', text: 'text-emerald-700' },
  invalid: { dot: 'bg-gray-400', text: 'text-gray-500' },
  yes: { dot: 'bg-emerald-500', text: 'text-emerald-700' },
  no: { dot: 'bg-red-500', text: 'text-red-600' },
};

export function Chip({ status, children }) {
  const s = chipStyles[status] || chipStyles.invalid;
  return (
    <span className={'inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ' + s.text}>
      <span className={'h-1.5 w-1.5 rounded-full ' + s.dot} />
      {children}
    </span>
  );
}
