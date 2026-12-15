import React, { useMemo, useState } from 'react';
import {
  Clock,
  HardDrive,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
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
type AttemptBoxView = 'menunggu' | 'semua_masuk';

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

  const [attemptBoxView, setAttemptBoxView] = useState<AttemptBoxView>('menunggu');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('semua');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<CombinedRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const toMs = (val: unknown) =>
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
      ? (val as { toMillis: () => number }).toMillis()
      : 0;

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
        updatedAt: member.lastLoginAt || member.updatedAt || member.requestedAt,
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

  const pendingAttemptRows = useMemo(
    () => rows.filter((r) => !r.isOwnerRow && r.hasSignedIn && !r.enabled),
    [rows]
  );

  const allAttemptRows = useMemo(
    () =>
      rows
        .filter((r) => !r.isOwnerRow && r.hasSignedIn)
        .slice()
        .sort(
          (a, b) =>
            toMs(b.member?.lastLoginAt || b.member?.requestedAt) -
            toMs(a.member?.lastLoginAt || a.member?.requestedAt)
        ),
    [rows]
  );

  const displayedAttemptRows =
    attemptBoxView === 'menunggu' ? pendingAttemptRows : allAttemptRows;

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
        row.note.toLowerCase().includes(q) ||
        (row.member?.uid || '').toLowerCase().includes(q)
      );
    });
  }, [rows, filterMode, searchQuery]);

  const activeCount = rows.filter((r) => r.enabled).length;
  const inactiveCount = rows.filter((r) => !r.enabled).length;
  const driveConnectedCount = rows.filter((r) => r.member?.driveConnected).length;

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
            Admin resmi:{' '}
            <span className="font-mono text-slate-900 dark:text-slate-200">
              {ADMIN_EMAILS.join(' · ')}
            </span>
            . Setiap akun Google yang mencoba masuk tercatat otomatis lengkap beserta status koneksi Google Drive-nya.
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
          <span aria-hidden="true">·</span>
          <span className="text-blue-600 dark:text-blue-400">Drive: {driveConnectedCount}</span>
        </div>
      </div>

      {/* Box 1: Form Tambah / Atur Email Anggota */}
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
            <label
              htmlFor="member-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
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
            <label
              htmlFor="member-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Catatan (opsional)
            </label>
            <input
              id="member-note"
              type="text"
              maxLength={VAULT_LIMITS.maxNoteLength}
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Misal: Sudah Bayar QRIS / Tim"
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

      {/* Box 2 (Dedicated Box): Akun yang Mencoba Masuk */}
      <section
        aria-labelledby="login-attempts-box-title"
        className="rounded-2xl border-2 border-amber-400/75 dark:border-amber-500/45 bg-amber-50/60 dark:bg-slate-900 p-3.5 sm:p-5 space-y-4 shadow-sm min-w-0"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-amber-200 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <h2
                id="login-attempts-box-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white"
              >
                Akun yang Mencoba Masuk
              </h2>
              <span
                className={`px-2.5 py-0.5 text-xs font-bold rounded-lg border tabular-nums ${
                  pendingAttemptRows.length > 0
                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                    : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30'
                }`}
              >
                {pendingAttemptRows.length} Menunggu ON
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Setiap akun Google yang mencoba masuk ditampilkan secara terperinci di kotak ini (nama, email, UID, waktu masuk pertama &amp; terakhir, jumlah percobaan, serta status Google Drive).
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-950 border border-amber-200 dark:border-slate-800 rounded-xl self-start max-w-full">
            <button
              type="button"
              onClick={() => setAttemptBoxView('menunggu')}
              className={`px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                attemptBoxView === 'menunggu'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Belum Aktif / OFF ({pendingAttemptRows.length})
            </button>
            <button
              type="button"
              onClick={() => setAttemptBoxView('semua_masuk')}
              className={`px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                attemptBoxView === 'semua_masuk'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Semua Akun Masuk ({allAttemptRows.length})
            </button>
          </div>
        </div>

        {displayedAttemptRows.length === 0 ? (
          <div className="rounded-xl bg-white/85 dark:bg-slate-950/70 border border-amber-200/80 dark:border-slate-800 px-4 py-6 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {attemptBoxView === 'menunggu'
                ? 'Tidak ada akun yang menunggu persetujuan saat ini'
                : 'Belum ada anggota yang mencoba masuk'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {attemptBoxView === 'menunggu'
                ? 'Jika ada pengguna baru masuk lewat Google dan belum diaktifkan, detail lengkap akun mereka akan langsung muncul di kotak ini.'
                : 'Setiap akun non-admin yang login menggunakan Google akan langsung tercatat di sini.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayedAttemptRows.map((row) => {
              const member = row.member;
              const initials = (row.displayName || row.email || '?')
                .trim()
                .slice(0, 2)
                .toUpperCase();
              const firstAttempt = formatTimestampID(member?.requestedAt);
              const lastAttempt = formatTimestampID(
                member?.lastLoginAt || member?.updatedAt || member?.requestedAt
              );
              const attemptCount = member?.loginAttempts ?? 1;
              const hasDrive = Boolean(member?.driveConnected);
              const driveMail = member?.driveEmail || row.email;

              return (
                <div
                  key={`attempt_${row.key}`}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    !row.enabled
                      ? 'bg-white dark:bg-slate-950 border-amber-300 dark:border-amber-500/40'
                      : 'bg-white dark:bg-slate-950 border-emerald-300/80 dark:border-emerald-500/30'
                  }`}
                >
                  {/* Top Identity & Actions Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {member?.photoURL ? (
                        <img
                          src={member.photoURL}
                          alt={row.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 flex items-center justify-center text-xs font-bold text-amber-900 dark:text-amber-300 shrink-0">
                          {initials}
                        </div>
                      )}

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {row.displayName}
                          </p>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                              row.enabled
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                : 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                            }`}
                          >
                            {row.enabled ? 'ON · Aktif' : 'OFF · Mencoba Masuk'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-700 dark:text-slate-300 break-all">
                          {row.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={row.enabled}
                        disabled={busyKey === row.key}
                        onClick={() => void handleToggleRow(row)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                          row.enabled
                            ? 'bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-700'
                            : 'bg-amber-500 text-slate-950 border-amber-600 hover:bg-amber-400'
                        }`}
                      >
                        {row.enabled ? (
                          <>
                            <ShieldCheck className="w-4 h-4" />
                            <span>ON · Aktif (Klik OFF)</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-4 h-4" />
                            <span>Aktifkan Akses (ON)</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmTarget(row)}
                        aria-label={`Hapus akun ${row.email}`}
                        className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 border border-slate-200 dark:border-slate-800 rounded-xl transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Detailed Metadata Breakdown Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Pertama Mencoba Masuk
                      </p>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {firstAttempt}
                      </p>
                    </div>

                    <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Terakhir Mencoba Masuk
                      </p>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {lastAttempt}
                      </p>
                    </div>

                    <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total Percobaan &amp; UID
                      </p>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums truncate" title={member?.uid}>
                        {attemptCount}x masuk · {member?.uid.slice(0, 10)}...
                      </p>
                    </div>

                    <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <HardDrive className="w-3 h-3" />
                        Memori Google Drive
                      </p>
                      <p
                        className={`font-medium mt-0.5 truncate ${
                          hasDrive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                        title={hasDrive ? driveMail : undefined}
                      >
                        {hasDrive ? `Sudah Terhubung (${driveMail})` : 'Belum Menghubungkan Drive'}
                      </p>
                    </div>
                  </div>

                  {row.note && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Catatan Admin: <span className="font-medium text-slate-800 dark:text-slate-200">{row.note}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Filter & Search Bar for Full Members Table */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl self-start overflow-x-auto max-w-full">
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
            placeholder="Cari email, nama, atau UID..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Full Member & Invite Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Anggota &amp; Email</th>
                <th className="py-3 px-4">Status Akun</th>
                <th className="py-3 px-4">Memori Drive</th>
                <th className="py-3 px-4">Terakhir Masuk / Update</th>
                <th className="py-3 px-4 text-right">Sakelar Akses (ON / OFF)</th>
                <th className="py-3 px-4 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                    Belum ada anggota yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isPendingLogin = !row.isOwnerRow && row.hasSignedIn && !row.enabled;
                  const hasDrive = Boolean(row.member?.driveConnected);
                  const attemptCount = row.member?.loginAttempts ?? (row.hasSignedIn ? 1 : 0);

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
                            Mencoba Masuk · Menunggu ON ({attemptCount}x)
                          </span>
                        ) : row.hasSignedIn ? (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            Aktif · Sudah Masuk ({attemptCount}x)
                          </span>
                        ) : (
                          'Undangan (Belum Login)'
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        {row.hasSignedIn ? (
                          hasDrive ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                              <HardDrive className="w-3.5 h-3.5" />
                              Drive Diingat
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">Belum Terhubung</span>
                          )
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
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
                                row.enabled
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-400'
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
