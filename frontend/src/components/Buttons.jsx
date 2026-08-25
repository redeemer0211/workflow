import React from 'react';

export function PrimaryBtn({ children, className = '', ...rest }) {
  return (
    <button
      {...rest}
      className={
        'rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-700 disabled:cursor-not-allowed disabled:bg-gray-300 ' +
        className
      }
    >
      {children}
    </button>
  );
}

export function GhostBtn({ children, className = '', ...rest }) {
  return (
    <button
      {...rest}
      className={
        'rounded-lg px-3.5 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 ' +
        className
      }
    >
      {children}
    </button>
  );
}

export function SmallBtn({ children, danger, className = '', ...rest }) {
  return (
    <button
      {...rest}
      className={
        'mr-3 text-xs font-medium transition-colors ' +
        (danger ? 'text-red-500 hover:text-red-700' : 'text-gray-500 hover:text-gray-900') +
        ' ' +
        className
      }
    >
      {children}
    </button>
  );
}
