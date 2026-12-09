import React, { useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Trash2, X, ZoomIn } from 'lucide-react';
import type { Language, PhotoAsset } from '../types/ledger';
import {
  ALLOWED_PHOTO_ACCEPT,
  compressImageFile,
  formatKb,
} from '../utils/photoCompression';
import { formatPhotoError, t } from '../i18n/translations';

interface PhotoLightboxProps {
  lang: Language;
  photo: PhotoAsset;
  onClose: () => void;
}

export const PhotoLightboxModal: React.FC<PhotoLightboxProps> = ({
  lang,
  photo,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl flex items-center justify-between gap-3 mb-3">
        <span className="text-white font-bold text-lg">
          {formatKb(photo.sizeBytes)}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[56px] px-5 rounded-xl bg-white text-black font-bold text-lg flex items-center gap-2"
        >
          <X className="w-5 h-5" aria-hidden="true" />
          <span>{t(lang, 'close')}</span>
        </button>
      </div>
      <img
        src={photo.dataUrl}
        alt={t(lang, 'viewPhoto')}
        className="max-h-[78vh] w-auto max-w-full rounded-xl object-contain bg-white"
      />
    </div>
  );
};

interface PhotoPickerProps {
  lang: Language;
  label: string;
  photoIds: string[];
  photosById: Map<string, PhotoAsset>;
  maxPhotos: number;
  onAddPhoto: (asset: PhotoAsset) => Promise<void> | void;
  onRemovePhoto: (photoId: string) => Promise<void> | void;
}

export const PhotoPicker: React.FC<PhotoPickerProps> = ({
  lang,
  label,
  photoIds,
  photosById,
  maxPhotos,
  onAddPhoto,
  onRemovePhoto,
}) => {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoAsset | null>(null);
  const [error, setError] = useState('');

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setCompressing(true);
    try {
      const remaining = Math.max(0, maxPhotos - photoIds.length);
      const selected = Array.from(files).slice(0, remaining);
      for (const file of selected) {
        const asset = await compressImageFile(file);
        await onAddPhoto(asset);
      }
    } catch (err) {
      setError(formatPhotoError(err, lang));
    } finally {
      setCompressing(false);
      if (cameraRef.current) cameraRef.current.value = '';
      if (galleryRef.current) galleryRef.current.value = '';
    }
  };

  const canAddMore = photoIds.length < maxPhotos;

  return (
    <div className="space-y-3">
      <label className="block text-lg font-bold">{label}</label>
      <p className="text-base text-[var(--text-secondary)]">
        {t(lang, 'photoPrivacyHint')}
      </p>

      {error && (
        <p className="text-base font-bold text-[var(--status-unpaid-text)]">
          {error}
        </p>
      )}

      {photoIds.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {photoIds.map((id) => {
            const photo = photosById.get(id);
            if (!photo) return null;
            return (
              <div
                key={id}
                className="rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-2 flex flex-col gap-2 w-36"
              >
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(photo)}
                  className="relative w-full h-28 rounded-lg overflow-hidden bg-black/10 flex items-center justify-center"
                >
                  <img
                    src={photo.dataUrl}
                    alt={t(lang, 'viewPhoto')}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 right-1 rounded-md bg-black/70 text-white px-2 py-0.5 text-xs font-bold flex items-center gap-1">
                    <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t(lang, 'viewPhoto')}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void onRemovePhoto(id)}
                  className="min-h-[56px] px-2 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-sm flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t(lang, 'removePhoto')}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {canAddMore && (
        <div className="flex flex-wrap gap-3">
          <input
            ref={cameraRef}
            type="file"
            accept={ALLOWED_PHOTO_ACCEPT}
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <input
            ref={galleryRef}
            type="file"
            accept={ALLOWED_PHOTO_ACCEPT}
            multiple={maxPhotos > 1}
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />

          <button
            type="button"
            disabled={compressing}
            onClick={() => cameraRef.current?.click()}
            className="min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
          >
            <Camera className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>
              {compressing ? t(lang, 'compressingPhoto') : t(lang, 'takePhoto')}
            </span>
          </button>

          <button
            type="button"
            disabled={compressing}
            onClick={() => galleryRef.current?.click()}
            className="min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
          >
            <ImageIcon className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'chooseFromGallery')}</span>
          </button>
        </div>
      )}

      {lightboxPhoto && (
        <PhotoLightboxModal
          lang={lang}
          photo={lightboxPhoto}
          onClose={() => setLightboxPhoto(null)}
        />
      )}
    </div>
  );
};
