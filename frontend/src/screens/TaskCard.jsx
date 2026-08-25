import React from 'react';
import { Lock } from 'lucide-react';
import { Chip } from '../components/Chip.jsx';
import { maskProcore } from '../utils/format.js';

export default function TaskCard({ task, index, locked, onStart }) {
  return (
    <div className={'rounded-xl border border-gray-100 p-5' + (locked ? ' opacity-50' : '')}>
      <div className="mb-2 flex items-start justify-between">
        <h4 className="text-sm font-semibold text-gray-900">{task.name}</h4>
        <span className="text-xs text-gray-300">#{String(index + 1).padStart(3, '0')}</span>
      </div>
      <div className="mb-4 font-mono text-xs text-gray-400">Procore # {maskProcore(task.procoreNumber)}</div>
      <div className="flex items-center justify-between">
        {locked ? (
          <span className="flex items-center gap-1.5 text-xs text-gray-400">
            <Lock className="h-3 w-3" />
            Locked
          </span>
        ) : (
          <>
            <Chip status="assigned">assigned</Chip>
            <button
              onClick={() => onStart(task.id)}
              className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-gray-700"
            >
              Start
            </button>
          </>
        )}
      </div>
    </div>
  );
}
