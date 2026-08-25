import React from 'react';

export function Topbar({ badge, badgeClass, title, sub, right }) {
  return (
    <div className="flex items-center justify-between border-b border-gray-100 bg-white px-8 py-4">
      <div className="flex items-center gap-3">
        <div
          className={
            'flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ' +
            (badgeClass || 'bg-gray-100 text-gray-600')
          }
        >
          {badge}
        </div>
        <div>
          <div className="text-sm font-medium text-gray-900">{title}</div>
          <div className="text-xs text-gray-400">{sub}</div>
        </div>
      </div>
      <div className="flex items-center gap-1">{right}</div>
    </div>
  );
}
