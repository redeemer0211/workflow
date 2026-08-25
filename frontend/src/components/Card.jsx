import React from 'react';

export function Card({ children, className = '' }) {
  return <div className={'mb-5 rounded-2xl border border-gray-100 bg-white p-6 ' + className}>{children}</div>;
}
