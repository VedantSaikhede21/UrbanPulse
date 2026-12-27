import React, { useRef, useState, useCallback } from 'react';
import { Camera, X, FileAudio, File } from 'lucide-react';
import { formatFileSize, getFileKind, isHeic, toJpeg, validateFile, ACCEPT_STRING, type FileKind } from '../../utils/file';

export type UploadState = 'local' | 'uploading' | 'uploaded' | 'failed';

export interface FileData {
  id: string;
  file: File;
  preview: string;
  kind: FileKind;
  name: string;
  size: number;
  lastModified: number;
  uploadState: UploadState;
}

interface FileUploadError {
  id: string;
  message: string;
}

export interface FileUploadProps {
  value: FileData[];
  onChange: (files: FileData[]) => void;
  maxFiles?: number;
  maxSizeMB?: number;
  disabled?: boolean;
  className?: string;
  multi?: boolean;
}

const FileCard: React.FC<{
  file: FileData;
  onRemove: (id: string) => void;
  disabled: boolean;
  cardRef?: React.Ref<HTMLDivElement>;
  tabIndex?: number;
}> = ({ file, onRemove, disabled, cardRef, tabIndex }) => {
  return (
    <div
      ref={cardRef}
      tabIndex={tabIndex ?? -1}
      className="relative group overflow-hidden rounded-xl border border-line bg-card animate-rise outline-none"
    >
      <div className="aspect-video overflow-hidden bg-ink">
        {file.kind === 'image' && (
          <img src={file.preview} alt={file.name} className="w-full h-full object-cover" />
        )}
        {file.kind === 'video' && (
          <video src={file.preview} controls className="w-full h-full object-contain" />
        )}
        {file.kind === 'audio' && (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-paper p-2">
            <FileAudio size={28} className="text-forest shrink-0" />
            <audio src={file.preview} controls className="w-full h-8 max-w-full" />
          </div>
        )}
        {file.kind === 'unknown' && (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-paper">
            <File size={28} className="text-muted" />
            <span className="text-sm text-muted">Unknown</span>
          </div>
        )}
      </div>

      {!disabled && (
        <button
          type="button"
          onClick={() => onRemove(file.id)}
          className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-ink text-paper hover:bg-forest"
          aria-label={`Remove ${file.name}`}
        >
          <X size={18} />
        </button>
      )}

      <div className="flex items-baseline justify-between gap-4 px-4 py-2.5">
        <p className="truncate" title={file.name}>{file.name}</p>
        <p className="shrink-0 text-sm text-muted">{formatFileSize(file.size)}</p>
      </div>
    </div>
  );
};

export const FileUpload: React.FC<FileUploadProps> = ({
  value,
  onChange,
  maxFiles = 5,
  maxSizeMB = 20,
  disabled = false,
  className = '',
  multi = true,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [errors, setErrors] = useState<FileUploadError[]>([]);
  const errorsRef = useRef<HTMLDivElement>(null);
  const fileCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const isDuplicate = useCallback((file: File): boolean => {
    return value.some(
      existing =>
        existing.name === file.name &&
        existing.size === file.size &&
        existing.lastModified === file.lastModified
    );
  }, [value]);

  // Preview URLs belong to whoever holds `value`: they must outlive this
  // component, which is unmounted when the form moves to its next step.
  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    const newErrors: FileUploadError[] = [];
    // A single-file picker replaces what is there.
    const remaining = multi ? maxFiles - value.length : maxFiles;
    const toAdd = files.slice(0, Math.max(0, remaining));

    if (files.length > remaining) {
      newErrors.push({
        id: `max-${Date.now()}`,
        message: `Maximum ${maxFiles} files allowed. ${files.length - remaining} file(s) not added.`,
      });
    }

    const validFiles: FileData[] = [];

    for (let file of toAdd) {
      if (multi && isDuplicate(file)) {
        newErrors.push({ id: `${file.name}-${Date.now()}`, message: `${file.name}: Already added.` });
        continue;
      }

      if (isHeic(file)) {
        const jpeg = await toJpeg(file);
        if (!jpeg) {
          newErrors.push({
            id: `${file.name}-${Date.now()}`,
            message: `${file.name}: This browser cannot read HEIC photos. Save it as a JPG and add it again.`,
          });
          continue;
        }
        file = jpeg;
      }

      const result = validateFile(file, maxSizeMB);
      if (!result.valid) {
        newErrors.push({ id: `${file.name}-${Date.now()}`, message: `${file.name}: ${result.error}` });
        continue;
      }

      const id = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const preview = URL.createObjectURL(file);

      validFiles.push({
        id,
        file,
        preview,
        kind: getFileKind(file.type),
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        uploadState: 'local',
      });
    }

    if (newErrors.length > 0) {
      setErrors(prev => [...prev, ...newErrors]);
      setTimeout(() => setErrors([]), 8000);
    }

    if (validFiles.length > 0) {
      if (!multi) value.forEach(f => URL.revokeObjectURL(f.preview));
      onChange(multi ? [...value, ...validFiles] : validFiles);
    }
  }, [value, onChange, maxFiles, maxSizeMB, multi, isDuplicate]);

  const removeFile = useCallback((id: string) => {
    const file = value.find(f => f.id === id);
    if (file) URL.revokeObjectURL(file.preview);
    const remaining = value.filter(f => f.id !== id);
    onChange(remaining);

    requestAnimationFrame(() => {
      const cards = Array.from(fileCardRefs.current.entries());
      const nextCard = cards.find(([fid]) => fid !== id);
      if (nextCard) {
        nextCard[1]?.focus();
      } else {
        dropZoneRef.current?.focus();
      }
    });
  }, [value, onChange]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  }, [addFiles, disabled]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!disabled) setDragOver(true);
  }, [disabled]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  }, []);

  const handleBrowse = useCallback(() => {
    if (!disabled && inputRef.current) {
      inputRef.current.click();
    }
  }, [disabled]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFiles(e.target.files);
    }
    e.target.value = '';
  }, [addFiles]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleBrowse();
    }
  }, [disabled, handleBrowse]);

  const setCardRef = useCallback((id: string) => (el: HTMLDivElement | null) => {
    if (el) fileCardRefs.current.set(id, el);
    else fileCardRefs.current.delete(id);
  }, []);

  return (
    <div className={`space-y-3 ${className}`}>
      <div
        ref={dropZoneRef}
        onClick={handleBrowse}
        onKeyDown={handleKeyDown}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        tabIndex={disabled ? -1 : 0}
        role="button"
        aria-label={dragOver ? 'Drop files here' : 'Upload files'}
        className={`
          flex min-h-[260px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
          ${dragOver
            ? 'border-forest bg-sage/30'
            : 'border-sage bg-card hover:border-forest'
          }
        `}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_STRING}
          multiple={multi}
          capture="environment"
          className="hidden"
          onChange={handleInputChange}
          disabled={disabled}
        />
        <Camera size={34} strokeWidth={1.6} className="mb-4 text-forest" aria-hidden="true" />
        <p className="text-xl font-semibold">{dragOver ? 'Drop it here' : 'Choose a photo, or drop it here'}</p>
        <p className="mt-2 max-w-sm text-muted">
          A video or a sound file works too. {maxFiles > 1 ? `Up to ${maxFiles} files, ` : 'Up to '}{maxSizeMB} MB{maxFiles > 1 ? ' each' : ''}.
        </p>
      </div>

      <div
        ref={errorsRef}
        role="alert"
        aria-live="polite"
        aria-atomic="true"
      >
        {errors.length > 0 && (
          <div className="space-y-1">
            {errors.map(err => (
              <p key={err.id} className="w-fit marked">
                {err.message}
              </p>
            ))}
          </div>
        )}
      </div>

      {value.length > 0 && (
        <div
          className={multi ? 'grid grid-cols-2 gap-3 md:grid-cols-4' : ''}
          role="list"
          aria-label={`${value.length} file${value.length !== 1 ? 's' : ''} attached`}
        >
          {value.map(f => (
            <div key={f.id} role="listitem" ref={setCardRef(f.id)}>
              <FileCard file={f} onRemove={removeFile} disabled={disabled} />
            </div>
          ))}
        </div>
      )}

    </div>
  );
};
