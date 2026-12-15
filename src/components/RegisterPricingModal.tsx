import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Download,
  ImagePlus,
  MessageCircle,
  Paperclip,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/formatters';

interface RegisterPricingModalProps {
  open: boolean;
  onClose: () => void;
  isSigningIn?: boolean;
  registeredEmail?: string;
}

export const REGISTRATION_PRICE_LABEL = 'Seikhlasnya';

const QRIS_IMAGE_URL = '/src/assets/images/qris_brankasdrive.png';
const ADMIN_WHATSAPP_NUMBER = '6282360815136';

const NOMINAL_OPTIONS = [
  { id: '5k', label: 'Rp 5.000' },
  { id: '10k', label: 'Rp 10.000' },
  { id: '25k', label: 'Rp 25.000' },
  { id: '50k', label: 'Rp 50.000' },
  { id: '100k', label: 'Rp 100.000' },
  { id: 'seikhlasnya', label: 'Seikhlasnya' },
] as const;

export const RegisterPricingModal: React.FC<RegisterPricingModalProps> = ({
  open,
  onClose,
  isSigningIn = false,
  registeredEmail = '',
}) => {
  const [selectedNominal, setSelectedNominal] = useState<string>('seikhlasnya');
  const [downloaded, setDownloaded] = useState(false);

  const [payerAccount, setPayerAccount] = useState(registeredEmail);
  const [proofNote, setProofNote] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [formHint, setFormHint] = useState<string | null>(null);
  const [lastWaUrl, setLastWaUrl] = useState<string | null>(null);
  const [sentSuccess, setSentSuccess] = useState(false);

  useEffect(() => {
    if (registeredEmail && !payerAccount) {
      setPayerAccount(registeredEmail);
    }
  }, [registeredEmail, payerAccount]);

  useEffect(() => {
    if (!proofFile || !proofFile.type.startsWith('image/')) {
      setProofPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(proofFile);
    setProofPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [proofFile]);

  if (!open) return null;

  const nominalLabel =
    NOMINAL_OPTIONS.find((item) => item.id === selectedNominal)?.label || 'Seikhlasnya';

  const handleDownloadQris = async () => {
    try {
      const response = await fetch(QRIS_IMAGE_URL);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'QRIS-BrankasDrive.png';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setDownloaded(true);
      setTimeout(() => setDownloaded(false), 2500);
    } catch {
      const anchor = document.createElement('a');
      anchor.href = QRIS_IMAGE_URL;
      anchor.download = 'QRIS-BrankasDrive.png';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
  };

  const buildWhatsAppMessage = (): string => {
    const accountText = payerAccount.trim() || registeredEmail || 'Pengguna Baru';
    const lines = [
      '*KONFIRMASI PEMBAYARAN QRIS BRANKASDRIVE*',
      '',
      `• Akun yang bayar: ${accountText}`,
      `• Nominal bayar: ${nominalLabel}`,
      proofFile
        ? `• Bukti pembayaran: ${proofFile.name} (${formatBytes(proofFile.size)})`
        : '• Bukti pembayaran: Dilampirkan di chat ini',
      proofNote.trim() ? `• Keterangan: ${proofNote.trim()}` : null,
      `• Waktu konfirmasi: ${new Date().toLocaleString('id-ID')}`,
      '',
      'Saya sudah melakukan pembayaran QRIS. Mohon verifikasi dan aktifkan akun BrankasDrive saya. Terima kasih.',
    ]
      .filter((line): line is string => line !== null)
      .join('\n');
    return lines;
  };

  const buildWhatsAppUrl = (): string => {
    const message = buildWhatsAppMessage();
    return `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] || null;
    setProofFile(picked);
    setFormHint(null);
    setSentSuccess(false);
    e.target.value = '';
  };

  const handleSendProofToWhatsApp = (e: React.FormEvent) => {
    e.preventDefault();
    setFormHint(null);

    const trimmedAccount = payerAccount.trim();
    if (!trimmedAccount) {
      setFormHint(
        'Masukkan email akun Google atau nama akun Anda agar admin dapat mengaktifkan akun yang membayar.'
      );
      return;
    }

    if (!proofFile && !proofNote.trim()) {
      setFormHint(
        'Pilih foto/screenshot bukti bayar atau isi keterangan pembayaran terlebih dahulu.'
      );
      return;
    }

    const waUrl = buildWhatsAppUrl();
    setLastWaUrl(waUrl);
    setSentSuccess(true);

    // Trigger direct WhatsApp redirect synchronously within user gesture
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();

    // Optionally copy PNG proof image to clipboard after opening WhatsApp
    if (
      proofFile &&
      proofFile.type === 'image/png' &&
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard?.write
    ) {
      void navigator.clipboard
        .write([
          new ClipboardItem({
            [proofFile.type]: proofFile,
          }),
        ])
        .catch(() => {});
    }
  };

  const handleShareProofFile = async () => {
    if (!proofFile) return;
    const navShare = navigator.share?.bind(navigator);
    const canShare =
      typeof navigator.canShare === 'function' && navigator.canShare({ files: [proofFile] });
    if (navShare && canShare) {
      try {
        await navShare({
          title: 'Bukti Pembayaran QRIS BrankasDrive',
          text: buildWhatsAppMessage(),
          files: [proofFile],
        });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  const canShareImageFile =
    Boolean(proofFile) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    (proofFile ? navigator.canShare({ files: [proofFile] }) : false);

  return (
    <div
      data-guest-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-pricing-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[90dvh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header */}
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/85 border border-emerald-600/40 flex items-center justify-center text-emerald-700 shrink-0">
              <Coffee className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="register-pricing-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                Aktivasi &amp; Pembayaran QRIS
              </h2>
              <p className="text-[11px] text-emerald-900/80 truncate">
                Bayar seikhlasnya · Kirim bukti otomatis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup pembayaran QRIS"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div className="text-center">
            <p className="font-display text-base sm:text-lg font-extrabold text-emerald-950">
              Bayar via QRIS untuk Akses Penuh
            </p>
            <p className="text-xs text-slate-700 mt-0.5">
              Scan kode QRIS di bawah, lalu kirim bukti pembayaran untuk aktivasi akun Anda.
            </p>
          </div>

          {/* White QRIS Card */}
          <div className="mx-auto max-w-[250px] rounded-2xl bg-white border-2 border-emerald-600/50 p-3 text-center shadow-md">
            <p className="font-display text-sm font-extrabold tracking-wide text-slate-900">
              BRANKASDRIVE
            </p>
            <p className="text-[11px] text-slate-500 mb-2">
              QRIS Nasional · BrankasDrive
            </p>
            <div className="bg-white rounded-xl p-1 border border-slate-200 inline-block">
              <img
                src={QRIS_IMAGE_URL}
                alt="QRIS pembayaran BrankasDrive"
                referrerPolicy="no-referrer"
                className="w-40 h-40 sm:w-44 sm:h-44 mx-auto object-contain rounded-lg"
              />
            </div>
          </div>

          {/* Simpan QRIS & Lanjut */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadQris()}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloaded ? 'QRIS Tersimpan!' : 'Simpan QRIS'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <span>Lanjut Lihat</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Nominal Chips */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {NOMINAL_OPTIONS.map((item) => {
              const active = selectedNominal === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedNominal(item.id)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-800 shadow-sm'
                      : 'bg-white/85 text-slate-800 border-emerald-600/35 hover:bg-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Payment Proof Submission Form (Right below QRIS) */}
          <form
            onSubmit={handleSendProofToWhatsApp}
            className="rounded-2xl bg-white/90 border border-emerald-600/35 p-3.5 space-y-3 shadow-sm"
          >
            <div className="flex items-center gap-2 min-w-0">
              <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
              <p className="text-xs font-bold text-slate-900 truncate">
                Kirim Bukti Pembayaran
              </p>
            </div>

            <div>
              <label
                htmlFor="qris-payer-account"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Akun yang Membayar (Email Google / Nama Akun)
              </label>
              <input
                id="qris-payer-account"
                type="text"
                value={payerAccount}
                onChange={(e) => {
                  setPayerAccount(e.target.value);
                  setFormHint(null);
                  setSentSuccess(false);
                }}
                placeholder="Contoh: budi@gmail.com / Budi Santoso"
                className="w-full px-3 py-2 text-xs bg-white border border-emerald-600/35 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                Lampirkan Bukti Bayar (Screenshot / Foto Struk QRIS)
              </span>
              {!proofFile ? (
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-emerald-600/55 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-900 text-xs font-semibold cursor-pointer transition-colors">
                  <ImagePlus className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Pilih Foto / Screenshot Bukti</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-emerald-50 border border-emerald-500/40">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {proofPreviewUrl ? (
                      <img
                        src={proofPreviewUrl}
                        alt="Pratinjau bukti pembayaran"
                        className="w-10 h-10 rounded-lg object-cover border border-emerald-600/30 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-white border border-emerald-500/30 flex items-center justify-center text-emerald-700 shrink-0">
                        <Paperclip className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {proofFile.name}
                      </p>
                      <p className="text-[11px] text-emerald-800 font-mono">
                        {formatBytes(proofFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProofFile(null);
                      setSentSuccess(false);
                    }}
                    aria-label="Hapus bukti terpilih"
                    className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div>
              <input
                type="text"
                value={proofNote}
                onChange={(e) => {
                  setProofNote(e.target.value);
                  setFormHint(null);
                  setSentSuccess(false);
                }}
                placeholder="Catatan tambahan (opsional, misal: nama pengirim / jam transfer)"
                className="w-full px-3 py-2 text-xs bg-white border border-emerald-600/30 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {formHint && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 font-medium">
                {formHint}
              </div>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Kirim Bukti Pembayaran</span>
            </button>

            {sentSuccess && lastWaUrl && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-400 text-xs text-emerald-950 space-y-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <p className="text-[11px] leading-relaxed">
                    Bukti pembayaran akun <strong>{payerAccount.trim()}</strong> ({nominalLabel})
                    otomatis dikirim ke WhatsApp admin. Jika belum terbuka otomatis, tekan tombol di
                    bawah:
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={lastWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Buka WhatsApp
                  </a>
                  {canShareImageFile && (
                    <button
                      type="button"
                      onClick={() => void handleShareProofFile()}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-white border border-emerald-600/40 text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Lampirkan Gambar
                    </button>
                  )}
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
