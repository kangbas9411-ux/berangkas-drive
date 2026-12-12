import React, { useMemo, useState } from 'react';
import { UserPlus, Search, Trash2, ShieldCheck, ShieldOff } from 'lucide-react';
import {
  deleteInviteRecord,
  isOwnerEmail,
  removeMemberRecord,
  toggleInviteAccess,
  toggleMemberAccess,
  upsertMemberInvite,
} from '../lib/vaultFirestore';
import { formatTimestampID } from '../lib/formatters';
import {
  ADMIN_EMAILS,
  MemberInviteRecord,
  MemberRecord,
  VAULT_LIMITS,
} from '../types/vault';
import { ConfirmActionModal } from './ConfirmActionModal';

interface OwnerAccessPanelProps {
  ownerUid: string;
  members: MemberRecord[];
  invites: MemberInviteRecord[];
}

type FilterMode = 'semua' | 'masuk' | 'aktif' | 'nonaktif';

interface CombinedRow {
  key: string;
  email: string;
  displayName: string;
  note: string;
  enabled: boolean;
  isOwnerRow: boolean;
  hasSignedIn: boolean;
  member?: MemberRecord;
  invite?: MemberInviteRecord;
  updatedAt: unknown;
}

export const OwnerAccessPanel: React.FC<OwnerAccessPanelProps> = ({
  ownerUid,
  members,
  invites,
}) => {
  const [newEmail, setNewEmail] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('semua');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<CombinedRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const rows = useMemo<CombinedRow[]>(() => {
    const map = new Map<string, CombinedRow>();

    for (const member of members) {
      const emailLower = member.email.toLowerCase();
      const isAdminAccount = isOwnerEmail(emailLower) || member.role === 'owner';
      map.set(emailLower, {
        key: `m_${member.uid}`,
        email: emailLower,
        displayName: member.displayName,
        note: isAdminAccount ? 'Admin Utama Aplikasi' : '',
        enabled: member.enabled,
        isOwnerRow: isAdminAccount,
        hasSignedIn: true,
        member,
        updatedAt: member.updatedAt || member.requestedAt,
      });
    }

    for (const invite of invites) {
      const emailLower = invite.email.toLowerCase();
      const existing = map.get(emailLower);
      if (existing) {
        existing.invite = invite;
        if (!existing.note && invite.note) {
          existing.note = invite.note;
        }
      } else {
        const isAdminAccount = isOwnerEmail(emailLower);
        map.set(emailLower, {
          key: `i_${invite.inviteId}`,
          email: emailLower,
          displayName: emailLower.split('@')[0],
          note: invite.note,
          enabled: invite.enabled,
          isOwnerRow: isAdminAccount,
          hasSignedIn: false,
          invite,
          updatedAt: invite.updatedAt || invite.createdAt,
        });
      }
    }

    const toMs = (val: unknown) =>
      val &&
      typeof val === 'object' &&
      'toMillis' in val &&
      typeof (val as { toMillis: () => number }).toMillis === 'function'
        ? (val as { toMillis: () => number }).toMillis()
        : 0;

    const getPriority = (row: CombinedRow) => {
      if (row.isOwnerRow) return 0;
      if (row.hasSignedIn && !row.enabled) return 1; // Baru mencoba masuk (belum ON)
      if (!row.hasSignedIn && !row.enabled) return 2; // Undangan OFF
      return 3; // Aktif ON
    };

    const list = Array.from(map.values());
    list.sort((a, b) => {
      const pa = getPriority(a);
      const pb = getPriority(b);
      if (pa !== pb) return pa - pb;
      const diff = toMs(b.updatedAt) - toMs(a.updatedAt);
      if (diff !== 0) return diff;
      return a.email.localeCompare(b.email);
    });
    return list;
  }, [members, invites]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (filterMode === 'masuk' && !row.hasSignedIn) return false;
      if (filterMode === 'aktif' && !row.enabled) return false;
      if (filterMode === 'nonaktif' && row.enabled) return false;
      if (!q) return true;
      return (
        row.email.includes(q) ||
        row.displayName.toLowerCase().includes(q) ||
        row.note.toLowerCase().includes(q)
      );
    });
  }, [rows, filterMode, searchQuery]);

  const activeCount = rows.filter((r) => r.enabled).length;
  const inactiveCount = rows.filter((r) => !r.enabled).length;

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const normalized = newEmail.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setFormError('Masukkan alamat email Google yang valid.');
      return;
    }
    if (isOwnerEmail(normalized)) {
      setFormError('Email admin utama sudah selalu aktif (ON).');
      return;
    }
    if (normalized.length > VAULT_LIMITS.maxEmailLength) {
      setFormError('Alamat email terlalu panjang.');
      return;
    }

    setIsAdding(true);
    try {
      await upsertMemberInvite(ownerUid, normalized, newNote, newEnabled, members);
      setNewEmail('');
      setNewNote('');
      setFormSuccess(
        `Akses untuk ${normalized} disimpan dengan status ${newEnabled ? 'ON (Aktif)' : 'OFF (Nonaktif)'}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan anggota.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleToggleRow = async (row: CombinedRow) => {
    if (row.isOwnerRow) return;
    setBusyKey(row.key);
    const nextEnabled = !row.enabled;
    try {
      if (row.member) {
        await toggleMemberAccess(row.member, nextEnabled);
      } else if (row.invite) {
        await toggleInviteAccess(row.invite, nextEnabled, members);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmTarget) return;
    setIsDeleting(true);
    try {
      if (confirmTarget.member) {
        await removeMemberRecord(confirmTarget.member.uid, confirmTarget.email);
      } else if (confirmTarget.invite) {
        await deleteInviteRecord(confirmTarget.invite.inviteId);
      }
      setConfirmTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Menu Khusus Admin
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            Anggota Masuk &amp; Kontrol Akses
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Admin resmi: <span className="font-mono text-slate-900 dark:text-slate-200">{ADMIN_EMAILS.join(' · ')}</span>. Setiap akun Google yang mencoba masuk (termasuk yang belum membayar) otomatis muncul di sini dalam status <strong>OFF</strong> agar Anda tinggal geser sakelar ON/OFF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
          <span>Masuk: {members.length}</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">ON: {activeCount}</span>
          <span aria-hidden="true">·</span>
          <span className={inactiveCount > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
            OFF: {inactiveCount}
          </span>
        </div>
      </div>

      <form
        onSubmit={handleAddInvite}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <UserPlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Tambah atau Atur Email Anggota</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label htmlFor="member-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Email Google Anggota
            </label>
            <input
              id="member-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nama@gmail.com"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-4">
            <label htmlFor="member-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Catatan (opsional)
            </label>
            <input
              id="member-note"
              type="text"
              maxLength={VAULT_LIMITS.maxNoteLength}
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Misal: Tim Operasional"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={newEnabled}
              onClick={() => setNewEnabled((v) => !v)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <span
                className={`w-8 h-4.5 rounded-full relative transition-colors ${
                  newEnabled ? 'bg-emerald-600' : 'bg-slate-400 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                    newEnabled ? 'left-4' : 'left-0.5'
                  }`}
                />
              </span>
              <span>{newEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="submit"
              disabled={isAdding}
              className="px-4 py-2 text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isAdding ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>

        {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}
        {formSuccess && <p className="text-xs text-emerald-600 dark:text-emerald-400">{formSuccess}</p>}
      </form>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl self-start">
          {(
            [
              { id: 'semua', label: 'Semua' },
              { id: 'masuk', label: 'Anggota Masuk' },
              { id: 'aktif', label: 'Aktif (ON)' },
              {
                id: 'nonaktif',
                label: inactiveCount > 0 ? `Menunggu / OFF (${inactiveCount})` : 'Menunggu / OFF',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari email atau nama anggota..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Anggota &amp; Email</th>
                <th className="py-3 px-4">Status Akun</th>
                <th className="py-3 px-4">Terakhir Diperbarui</th>
                <th className="py-3 px-4 text-right">Sakelar Akses (ON / OFF)</th>
                <th className="py-3 px-4 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                    Belum ada anggota yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isPendingLogin = !row.isOwnerRow && row.hasSignedIn && !row.enabled;
                  return (
                  <tr
                    key={row.key}
                    className={`transition-colors ${
                      isPendingLogin
                        ? 'bg-amber-50/70 dark:bg-amber-500/10 hover:bg-amber-100/70 dark:hover:bg-amber-500/15'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{row.displayName}</p>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono">{row.email}</span>
                        {row.note && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{row.note}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.isOwnerRow ? (
                        'Admin Aplikasi'
                      ) : isPendingLogin ? (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          Mencoba Masuk · Menunggu ON
                        </span>
                      ) : row.hasSignedIn ? (
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">
                          Aktif · Sudah Masuk
                        </span>
                      ) : (
                        'Undangan (Belum Login)'
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {formatTimestampID(row.updatedAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {row.isOwnerRow ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="w-4 h-4" />
                          Admin · Selalu ON
                        </span>
                      ) : (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={row.enabled}
                          disabled={busyKey === row.key}
                          onClick={() => handleToggleRow(row)}
                          className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <span
                            className={`w-9 h-5 rounded-full relative transition-colors ${
                              row.enabled ? 'bg-emerald-600' : 'bg-slate-400 dark:bg-slate-600'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                                row.enabled ? 'left-4.5' : 'left-0.5'
                              }`}
                            />
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              row.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {row.enabled ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5" />
                                ON · Aktif
                              </>
                            ) : (
                              <>
                                <ShieldOff className="w-3.5 h-3.5" />
                                OFF · Nonaktif
                              </>
                            )}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {!row.isOwnerRow && (
                        <button
                          type="button"
                          onClick={() => setConfirmTarget(row)}
                          aria-label={`Hapus akses ${row.email}`}
                          className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(confirmTarget)}
        title="Hapus Data Anggota?"
        description={
          confirmTarget
            ? `Apakah Anda yakin ingin menghapus ${confirmTarget.email} dari daftar anggota? Akses mereka akan dicabut seketika.`
            : ''
        }
        confirmLabel="Hapus Anggota"
        isBusy={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
};
