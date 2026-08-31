import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';
import { Chip } from '../components/Chip.jsx';
import { formatFileSize } from '../utils/format.js';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export default function UploadTasksTab() {
  const showToast = useToast();
  const [users, setUsers] = useState([]);
  const [rows, setRows] = useState([]);
  const fileRef = useRef(null);

  useEffect(() => {
    api
      .listUsers()
      .then((d) => setUsers(d.users))
      .catch(() => {});
  }, []);

  function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;

    // Reject oversized files before we ever hand them to FileReader/XLSX —
    // parsing happens entirely in the browser, so a huge file would freeze
    // the tab rather than fail gracefully if we let it through first.
    if (file.size > MAX_FILE_SIZE) {
      showToast('That file is ' + formatFileSize(file.size) + ' — the max is 5 MB. Choose a smaller file.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
        const out = raw
          .map((r) => {
            const keys = Object.keys(r);
            // Templates people type by hand often add a trailing colon
            // ("Employee No:") like a form label — .trim() alone only
            // strips whitespace, not punctuation, so that colon would
            // otherwise silently break the match against the recognized
            // name list below.
            const normalize = (s) => s.trim().toLowerCase().replace(/[:.]+$/, '').trim();
            const findKey = (names) => keys.find((k) => names.includes(normalize(k)));
            const nameKey = findKey(['name', 'record name', 'vendor name']);
            const procoreKey = findKey(['procore number', 'procore #', 'procore no', 'procore']);
            const empKey = findKey(['employee number', 'employee #', 'employee no', 'emp number', 'emp #']);
            return {
              name: nameKey ? String(r[nameKey]).trim() : '',
              procoreNumber: procoreKey ? String(r[procoreKey]).trim() : '',
              employeeNumber: empKey ? String(r[empKey]).trim() : '',
            };
          })
          .filter((r) => r.name);
        setRows(out);
      } catch (err) {
        showToast("Couldn't read that file. Check the format and try again.");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function doImport() {
    try {
      const d = await api.importTasks(rows);
      showToast('Imported ' + d.imported + ' task(s)');
      setRows([]);
      if (fileRef.current) fileRef.current.value = '';
    } catch (e) {
      showToast(e.message);
    }
  }

  return (
    <Card>
      <h3 className="mb-1 text-sm font-semibold text-gray-900">Upload a task spreadsheet</h3>
      <p className="mb-5 text-sm leading-relaxed text-gray-500">
        Columns expected: <span className="font-mono text-xs text-gray-700">Name</span>,{' '}
        <span className="font-mono text-xs text-gray-700">Procore Number</span>,{' '}
        <span className="font-mono text-xs text-gray-700">Employee Number</span>. CSV or XLSX, up to 5 MB. The employee
        number is matched against each person's completed profile, and their full name is pulled in automatically.
      </p>
      <div className="mb-5 rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">
        Choose a file to preview it before importing (max 5 MB)
        <br />
        <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} className="mt-3 text-sm text-gray-600" />
      </div>

      {rows.length > 0 && (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
                <th className="py-2.5">Name</th>
                <th>Procore #</th>
                <th>Employee #</th>
                <th>Matched to</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const match = users.find(
                  (u) => u.role === 'user' && !u.onLeave && (u.employeeNumber || '').toLowerCase() === r.employeeNumber.toLowerCase()
                );
                // Exists, but on leave — the backend deliberately won't
                // auto-assign to them either, so the preview should say so
                // rather than claim a match that won't actually happen.
                const onLeaveMatch =
                  !match &&
                  users.find(
                    (u) => u.role === 'user' && u.onLeave && (u.employeeNumber || '').toLowerCase() === r.employeeNumber.toLowerCase()
                  );
                return (
                  <tr key={i} className="border-b border-gray-50 text-gray-700">
                    <td className="py-3">{r.name}</td>
                    <td className="font-mono text-xs">{r.procoreNumber || <span className="text-gray-300">—</span>}</td>
                    <td className="font-mono text-xs">{r.employeeNumber || <span className="text-gray-300">none</span>}</td>
                    <td>
                      {match ? (
                        match.fullName
                      ) : onLeaveMatch ? (
                        <span className="text-gray-400">{onLeaveMatch.fullName} (on leave)</span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    <td>
                      {match ? (
                        <Chip status="assigned">matched</Chip>
                      ) : onLeaveMatch ? (
                        <Chip status="invalid">on leave</Chip>
                      ) : (
                        <Chip status="invalid">no match</Chip>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-5">
            <PrimaryBtn onClick={doImport}>Import {rows.length} task(s)</PrimaryBtn>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-gray-400">
            Rows flagged "no match" will still import but stay unassigned until that employee number matches a profile, or
            you reassign it manually in All Tasks. Rows flagged "on leave" import unassigned too — they won't be
            auto-assigned to someone who's away.
          </p>
        </>
      )}
    </Card>
  );
}
