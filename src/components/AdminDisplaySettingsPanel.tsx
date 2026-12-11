import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Columns2,
  Columns3,
  LayoutGrid,
  List,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Type,
} from 'lucide-react';
import { saveAppSettings } from '../lib/vaultFirestore';
import {
  AppSettingsRecord,
  DEFAULT_APP_SETTINGS,
  GridColumnsMode,
  LandingLayoutMode,
  VAULT_LIMITS,
} from '../types/vault';

interface AdminDisplaySettingsPanelProps {
  adminUid: string;
  adminEmail: string;
  currentSettings: AppSettingsRecord;
}

export const AdminDisplaySettingsPanel: React.FC<AdminDisplaySettingsPanelProps> = ({
  adminUid,
  adminEmail,
  currentSettings,
}) => {
  const [brandTitle, setBrandTitle] = useState(currentSettings.brandTitle);
  const [heroBadge, setHeroBadge] = useState(currentSettings.heroBadge);
  const [heroTitle, setHeroTitle] = useState(currentSettings.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(currentSettings.heroSubtitle);
  const [feature4Badge, setFeature4Badge] = useState(currentSettings.feature4Badge);
  const [feature4Title, setFeature4Title] = useState(currentSettings.feature4Title);
  const [feature4Desc, setFeature4Desc] = useState(currentSettings.feature4Desc);
  const [footerText, setFooterText] = useState(currentSettings.footerText);

  const [defaultCardLayout, setDefaultCardLayout] = useState<'grid' | 'list'>(
    currentSettings.defaultCardLayout
  );
  const [landingLayout, setLandingLayout] = useState<LandingLayoutMode>(
    currentSettings.landingLayout
  );
  const [gridColumns, setGridColumns] = useState<GridColumnsMode>(
    currentSettings.gridColumns
  );

  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setBrandTitle(currentSettings.brandTitle);
    setHeroBadge(currentSettings.heroBadge);
    setHeroTitle(currentSettings.heroTitle);
    setHeroSubtitle(currentSettings.heroSubtitle);
    setFeature4Badge(currentSettings.feature4Badge);
    setFeature4Title(currentSettings.feature4Title);
    setFeature4Desc(currentSettings.feature4Desc);
    setFooterText(currentSettings.footerText);
    setDefaultCardLayout(currentSettings.defaultCardLayout);
    setLandingLayout(currentSettings.landingLayout);
    setGridColumns(currentSettings.gridColumns);
  }, [currentSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setIsSaving(true);
    try {
      await saveAppSettings(adminUid, {
        brandTitle,
        heroBadge,
        heroTitle,
        heroSubtitle,
        feature4Badge,
        feature4Title,
        feature4Desc,
        footerText,
        defaultCardLayout,
        landingLayout,
        gridColumns,
      });
      setNotice({
        type: 'success',
        text: 'Kata-kata tampilan dan tata letak berhasil disimpan untuk seluruh pengguna.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan tampilan.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setBrandTitle(DEFAULT_APP_SETTINGS.brandTitle);
    setHeroBadge(DEFAULT_APP_SETTINGS.heroBadge);
    setHeroTitle(DEFAULT_APP_SETTINGS.heroTitle);
    setHeroSubtitle(DEFAULT_APP_SETTINGS.heroSubtitle);
    setFeature4Badge(DEFAULT_APP_SETTINGS.feature4Badge);
    setFeature4Title(DEFAULT_APP_SETTINGS.feature4Title);
    setFeature4Desc(DEFAULT_APP_SETTINGS.feature4Desc);
    setFooterText(DEFAULT_APP_SETTINGS.footerText);
    setDefaultCardLayout(DEFAULT_APP_SETTINGS.defaultCardLayout);
    setLandingLayout(DEFAULT_APP_SETTINGS.landingLayout);
    setGridColumns(DEFAULT_APP_SETTINGS.gridColumns);
    setNotice({
      type: 'success',
      text: 'Isi formulir dikembalikan ke bawaan. Tekan Simpan Pengaturan untuk menerapkannya.',
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Menu Khusus Admin · {adminEmail}
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1">
            Pengaturan Kata Tampilan &amp; Tata Letak
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Ubah teks halaman depan, nama aplikasi, keterangan poin 04, serta tata letak kartu dan beranda secara langsung.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Kembalikan Bawaan
        </button>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-500/10 border-red-300 dark:border-red-500/30 text-red-900 dark:text-red-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Section 1: Tata Letak */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Tata Letak Tampilan</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Landing Hero Arrangement */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Posisi Halaman Awal
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {(
                [
                  { id: 'split-right', label: 'Gambar di Kanan' },
                  { id: 'split-left', label: 'Gambar di Kiri' },
                  { id: 'centered', label: 'Tengah (Terpusat)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLandingLayout(opt.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold text-left border cursor-pointer transition-colors ${
                    landingLayout === opt.id
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Default Card Layout */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Tata Letak Kartu Berangkas
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => setDefaultCardLayout('grid')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  defaultCardLayout === 'grid'
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Grid Menyamping
              </button>
              <button
                type="button"
                onClick={() => setDefaultCardLayout('list')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  defaultCardLayout === 'list'
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Daftar Menurun
              </button>
            </div>
          </div>

          {/* Grid Columns */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Jumlah Kolom Grid Desktop
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => setGridColumns('3')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  gridColumns === '3'
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                3 Kolom Kartu
              </button>
              <button
                type="button"
                onClick={() => setGridColumns('2')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  gridColumns === '2'
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                2 Kolom Kartu (Lebar)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Kata-Kata Tampilan */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Type className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Edit Kata-Kata Tampilan</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="admin-brand-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Nama Brand / Judul Aplikasi
            </label>
            <input
              id="admin-brand-title"
              type="text"
              required
              maxLength={VAULT_LIMITS.maxBrandTitleLength}
              value={brandTitle}
              onChange={(e) => setBrandTitle(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="admin-hero-badge"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Teks Label Atas (Tagline Hero)
            </label>
            <input
              id="admin-hero-badge"
              type="text"
              required
              maxLength={VAULT_LIMITS.maxHeroBadgeLength}
              value={heroBadge}
              onChange={(e) => setHeroBadge(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="admin-hero-title"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Judul Besar Halaman Awal
          </label>
          <input
            id="admin-hero-title"
            type="text"
            required
            maxLength={VAULT_LIMITS.maxHeroTitleLength}
            value={heroTitle}
            onChange={(e) => setHeroTitle(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <label
            htmlFor="admin-hero-subtitle"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Paragraf Penjelasan Halaman Awal
          </label>
          <textarea
            id="admin-hero-subtitle"
            rows={3}
            required
            maxLength={VAULT_LIMITS.maxHeroSubtitleLength}
            value={heroSubtitle}
            onChange={(e) => setHeroSubtitle(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Keterangan Poin 04 (Bagian Bawah Beranda)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="admin-f4-badge"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Label Poin 04
              </label>
              <input
                id="admin-f4-badge"
                type="text"
                required
                maxLength={80}
                value={feature4Badge}
                onChange={(e) => setFeature4Badge(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-f4-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Judul Poin 04
              </label>
              <input
                id="admin-f4-title"
                type="text"
                required
                maxLength={VAULT_LIMITS.maxFeatureTitleLength}
                value={feature4Title}
                onChange={(e) => setFeature4Title(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-f4-desc"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Deskripsi Poin 04
            </label>
            <textarea
              id="admin-f4-desc"
              rows={2}
              required
              maxLength={VAULT_LIMITS.maxFeatureDescLength}
              value={feature4Desc}
              onChange={(e) => setFeature4Desc(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="admin-footer-text"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Teks Footer Bawah
          </label>
          <input
            id="admin-footer-text"
            type="text"
            required
            maxLength={VAULT_LIMITS.maxFooterTextLength}
            value={footerText}
            onChange={(e) => setFooterText(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan Tampilan'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
