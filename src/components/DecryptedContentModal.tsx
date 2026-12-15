import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { VaultFileRecord } from '../types/vault';

export interface DecryptedViewerPayload {
  file: VaultFileRecord;
  text: string;
  kind: 'url' | 'html' | 'note';
}

interface DecryptedContentModalProps {
  data: DecryptedViewerPayload | null;
  onClose: () => void;
  onDownloadRaw: (file: VaultFileRecord) => void;
}

export const DecryptedContentModal: React.FC<DecryptedContentModalProps> = ({
  data,
  onClose,
  onDownloadRaw,
}) => {
  const [copied, setCopied] = useState(false);
  const [htmlTab, setHtmlTab] = useState<'preview' | 'code'>('preview');

  if (!data) return null;

  let parsedUrl: { title?: string; url?: string; note?: string } | null = null;
  if (data.kind === 'url') {
    try {
      parsedUrl = JSON.parse(data.text);
    } catch {
      parsedUrl = { url: data.text.trim() };
    }
  }

  const safeHref =
    parsedUrl?.url && /^https?:\/\//i.test(parsedUrl.url) ? parsedUrl.url : undefined;

  const handleCopy = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-lg vault-popup-green rounded-2xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
              {parsedUrl?.title || data.file.originalName}
            </h2>
            <p className="text-xs text-emerald-900 flex items-center gap-1.5 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              Didekripsi AES-256-GCM · SHA-256 Terverifikasi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {data.kind === 'url' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-white/90 border border-emerald-500/35">
                <p className="text-xs text-slate-600 mb-1">Alamat URL</p>
                <p className="font-mono text-sm text-blue-700 break-all">
                  {parsedUrl?.url || data.text}
                </p>
              </div>
              {parsedUrl?.note && (
                <div className="p-3.5 rounded-xl bg-white/90 border border-emerald-500/35">
                  <p className="text-xs text-slate-600 mb-1">Catatan</p>
                  <p className="text-sm text-slate-900 whitespace-pre-wrap">
                    {parsedUrl.note}
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopy(parsedUrl?.url || data.text)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'URL Disalin' : 'Salin URL'}
                </button>
                {safeHref && (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-primary"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Kunjungi Tautan
                  </a>
                )}
              </div>
            </div>
          )}

          {data.kind === 'html' && (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1 p-1 bg-white/75 border border-emerald-500/35 rounded-xl">
                <button
                  type="button"
                  onClick={() => setHtmlTab('preview')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    htmlTab === 'preview'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-700'
                  }`}
                >
                  Pratinjau Aman
                </button>
                <button
                  type="button"
                  onClick={() => setHtmlTab('code')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    htmlTab === 'code'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-700'
                  }`}
                >
                  Kode Sumber HTML
                </button>
              </div>

              {htmlTab === 'preview' ? (
                <iframe
                  title="Pratinjau HTML Terenkripsi"
                  sandbox=""
                  srcDoc={data.text}
                  className="w-full h-72 rounded-xl border border-emerald-500/35 bg-white"
                />
              ) : (
                <pre className="p-3.5 rounded-xl bg-white/90 border border-emerald-500/35 text-xs font-mono text-slate-900 overflow-x-auto max-h-72 whitespace-pre-wrap">
                  {data.text}
                </pre>
              )}
            </div>
          )}

          {data.kind === 'note' && (
            <div className="space-y-3">
              <pre className="p-3.5 rounded-xl bg-white/90 border border-emerald-500/35 text-sm text-slate-900 whitespace-pre-wrap max-h-72 overflow-y-auto font-sans leading-relaxed">
                {data.text}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopy(data.text)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Teks Disalin' : 'Salin Data'}
              </button>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => onDownloadRaw(data.file)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh File Asli
          </button>
        </div>
      </div>
    </div>
  );
};
