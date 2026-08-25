import React from 'react';

export function EmptyState({ children }) {
  return <div className="rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">{children}</div>;
}
