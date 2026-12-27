import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader, Mic } from 'lucide-react';
import { apiFetch, apiUpload } from '../../lib/api';
import { MapPicker, type LocationData } from '../../components/ui/MapPicker';
import { FileUpload, type FileData } from '../../components/ui/FileUpload';
import { StepIndicator } from '../../components/ui/StepIndicator';
import { useToast } from '../../components/ui/Toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { MAX_RECORDING_SECONDS, recordingExtension, useMediaRecorder } from '../../hooks/useMediaRecorder';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { CITY_CENTER, CITY_NAME, CITY_RADIUS_METERS } from '../../lib/city';
import { reverseGeocode } from '../../utils/location';
import { latLng } from 'leaflet';

type Step = 1 | 2 | 3 | 4;

interface Uploaded {
  key: string;
  latitude?: number | null;
  longitude?: number | null;
}

async function uploadMedia(file: File): Promise<Uploaded> {
  let res: Response;
  try {
    res = await apiUpload('/api/upload', file);
  } catch {
    throw new Error('We could not reach the server. Check your connection.');
  }
  if (res.ok) return res.json();
  if (res.status === 401) throw new Error('Your sign-in has expired. Sign in again.');
  if (res.status === 413) throw new Error('That file is too large.');
  if (res.status === 429) throw new Error('Too many uploads in a row. Wait a minute and try again.');
  const detail = (await res.json().catch(() => null))?.detail;
  throw new Error(typeof detail === 'string' ? detail : `The server could not save it (error ${res.status}).`);
}

function insideCity(lat: number, lng: number): boolean {
  return latLng(lat, lng).distanceTo(CITY_CENTER) <= CITY_RADIUS_METERS;
}

export const ReportIssue: React.FC = () => {
  useDocumentTitle('Report Issue');
  const navigate = useNavigate();
  const { toast } = useToast();
  const breadcrumbs = useBreadcrumbs();
  const [step, setStep] = useState<Step>(1);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [files, setFiles] = useState<FileData[]>([]);
  const [category, setCategory] = useState('Roads & Potholes');
  const [description, setDescription] = useState('');
  const [latitude, setLatitude] = useState(CITY_CENTER.lat);
  const [longitude, setLongitude] = useState(CITY_CENTER.lng);
  const [address, setAddress] = useState<string | undefined>();
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Uploaded | null>(null);
  const [descriptionMissing, setDescriptionMissing] = useState(false);
  const voice = useMediaRecorder();
  const submittingRef = useRef(false);
  const photoUpload = useRef<{ id: string; result: Promise<Uploaded> } | null>(null);
  const voiceUpload = useRef<{ url: string; result: Promise<Uploaded> } | null>(null);

  const handleLocationChange = useCallback((loc: LocationData) => {
    setLatitude(loc.latitude);
    setLongitude(loc.longitude);
    setAddress(loc.address);
    setLocationConfirmed(true);
  }, []);

  const attachment = files.length > 0 ? files[0] : null;
  const outsideCity = locationConfirmed && !insideCity(latitude, longitude);

  // Upload as soon as a file is chosen: a failure shows while it can still be
  // fixed, and a photo's own location is ready for the last step.
  const startUpload = useCallback((file: FileData) => {
    const result = uploadMedia(file.file);
    photoUpload.current = { id: file.id, result };
    setMediaError(null);
    result.then(
      uploaded => { if (photoUpload.current?.result === result) setPhoto(uploaded); },
      (err: Error) => { if (photoUpload.current?.result === result) setMediaError(err.message); },
    );
    return result;
  }, []);

  useEffect(() => {
    if (attachment && photoUpload.current?.id === attachment.id) return;
    photoUpload.current = null;
    setPhoto(null);
    setMediaError(null);
    if (attachment) startUpload(attachment);
  }, [attachment, startUpload]);

  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => () => filesRef.current.forEach(f => URL.revokeObjectURL(f.preview)), []);

  const goToStep = (next: Step) => {
    voice.stopRecording();
    voice.stopPlayback();
    setStep(next);
  };

  const usePhotoLocation = async () => {
    const lat = photo?.latitude;
    const lng = photo?.longitude;
    if (lat == null || lng == null) return;
    handleLocationChange({ latitude: lat, longitude: lng });
    const found = await reverseGeocode(lat, lng);
    if (found) setAddress(found);
  };

  const submit = async (withoutFailed: boolean) => {
    if (!description.trim()) {
      toast({ type: 'error', title: 'Description required', message: 'Add a short description of the issue before submitting.' });
      return;
    }
    if (!locationConfirmed) {
      toast({ type: 'error', title: 'Location not confirmed', message: 'Click the map or use GPS to confirm your location before submitting.' });
      return;
    }
    if (outsideCity) {
      toast({ type: 'error', title: `Outside ${CITY_NAME}`, message: 'Move the pin to the place of the problem inside the city.' });
      return;
    }

    let mediaKey: string | null = null;
    let voiceKey: string | null = null;
    let failed = false;

    if (attachment) {
      try {
        const current = photoUpload.current;
        // A failed upload is tried again on each submit.
        mediaKey = (await (current && !mediaError ? current.result : startUpload(attachment))).key;
      } catch (err) {
        setMediaError((err as Error).message);
        failed = true;
      }
    }

    if (voice.blob && voice.blobUrl) {
      try {
        if (voiceUpload.current?.url !== voice.blobUrl) {
          const file = new File([voice.blob], `voice-${Date.now()}.${recordingExtension(voice.blob.type)}`, { type: voice.blob.type });
          voiceUpload.current = { url: voice.blobUrl, result: uploadMedia(file) };
        }
        voiceKey = (await voiceUpload.current.result).key;
        setVoiceError(null);
      } catch (err) {
        voiceUpload.current = null;
        setVoiceError((err as Error).message);
        failed = true;
      }
    }

    if (failed && !withoutFailed) {
      toast({ type: 'error', title: 'An attachment did not upload', message: 'Nothing has been sent yet. Try again, or submit without it.' });
      return;
    }

    // An audio file picked in step 1 is a voice note, unless one was recorded.
    if (attachment?.kind === 'audio' && !voice.blob) {
      voiceKey = mediaKey;
      mediaKey = null;
    }

    try {
      const res = await apiFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category,
          severity: 'medium',
          description,
          latitude,
          longitude,
          original_media_url: mediaKey,
          voice_note_url: voiceKey,
          status: 'reported',
          priority_score: 2,
          priority_reason: '',
        }),
      });
      if (res.ok) {
        const created = await res.json();
        toast({ type: 'success', title: 'Report submitted', message: 'We have it. You can follow every step from your dashboard.' });
        navigate(`/citizen/processing/${created.id}`);
        return true;
      }
      const detail = (await res.json().catch(() => null))?.detail;
      const message = res.status === 401
        ? 'Your sign-in has expired. Sign in again.'
        : res.status === 429
          ? 'Too many reports in a row. Wait a minute and try again.'
          : typeof detail === 'string' ? detail : `The server could not save your report (error ${res.status}).`;
      toast({ type: 'error', title: 'Submission failed', message });
    } catch {
      toast({ type: 'error', title: 'Network error', message: 'Could not reach server. Please check your connection.' });
    }
  };

  const handleSubmit = async (withoutFailed = false) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    if (await submit(withoutFailed)) return;
    submittingRef.current = false;
    setSubmitting(false);
  };

  const categories = [
    'Roads & Potholes',
    'Water Leak',
    'Garbage & Sanitation',
    'Streetlight & Electrical',
    'Signage & Hazards'
  ];

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-8 min-h-screen text-foreground font-sans">
      
      <Breadcrumbs items={breadcrumbs} />
      {/* Header */}
      <div className="border-b border-border-default pb-6">
        <div>
          <h1 className="text-xl font-serif italic font-bold">Report an issue</h1>
          <p className="mt-1 text-body-sm text-text-secondary">Takes about a minute. Add a photo and a map pin so the right team finds it first time.</p>
        </div>
      </div>

      <StepIndicator
        steps={['Evidence', 'Details', 'Location']}
        currentStep={step}
      />

      {/* Form Steps */}
      {step === 1 && (
        <div className="space-y-6">
          <FileUpload
            value={files}
            onChange={setFiles}
            maxFiles={1}
            maxSizeMB={20}
            multi={false}
          />
          <p className="text-[10px] font-mono text-text-tertiary">
            {files.length === 0
              ? 'One photo is supported per report.'
              : mediaError ? '' : photo ? '1 file selected — will be attached to the report.' : 'Uploading…'}
          </p>
          {mediaError && attachment && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded border border-status-escalated/30 bg-status-escalated/5 p-3">
              <p className="text-caption text-status-escalated">The file did not upload. {mediaError}</p>
              <button type="button" onClick={() => startUpload(attachment)} className="focus-ring rounded border border-border-default px-3 py-1.5 text-xs">
                Try again
              </button>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 pt-4 border-t border-border-default">
            <button
              type="button"
              aria-label="Skip to details step"
              onClick={() => setStep(2)}
              className="focus-ring -my-2 inline-flex min-h-[44px] items-center rounded-md px-2 font-mono text-xs text-text-tertiary hover:text-foreground"
            >
              Skip Photo Attachment
            </button>
            <button
              type="button"
              aria-label="Next step: details"
              onClick={() => setStep(2)}
              className="focus-ring inline-flex min-h-[44px] items-center justify-center rounded-lg bg-brand-lime px-6 font-semibold text-sm text-background hover:bg-brand-lime-hover"
            >
              Next: details →
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          {attachment && (
            <div className="relative rounded overflow-hidden border border-border-default">
              {attachment.kind === 'video' ? (
                <video src={attachment.preview} controls className="w-full h-40 bg-black object-contain" />
              ) : attachment.kind === 'audio' ? (
                <audio src={attachment.preview} controls className="w-full p-3 pr-24" />
              ) : (
                <img src={attachment.preview} alt="Report Attachment Preview" className="w-full h-40 object-cover" />
              )}
              <button
                type="button"
                onClick={() => { URL.revokeObjectURL(attachment.preview); setFiles([]); }}
                aria-label="Remove photo attachment"
                className="focus-ring absolute top-2 right-2 bg-black/60 text-white rounded-full px-2 py-1 text-[10px] hover:bg-black"
              >
                ✕ Remove
              </button>
            </div>
          )}

          <div className="space-y-2">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-text-tertiary">
              Issue category
            </span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-label="Issue category">
              {categories.map(c => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                  className={`focus-ring flex min-h-[44px] items-center justify-between gap-2 rounded border p-3 text-left text-sm font-medium transition-all duration-150 ${category === c
                    ? 'border-brand-lime bg-brand-soft text-brand-lime'
                    : 'border-border-default bg-panel-card text-text-secondary hover:border-border-hover hover:text-foreground'
                  }`}
                >
                  {c}
                  {category === c && <CheckCircle2 size={15} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {/* htmlFor/id pair: the visible label was previously unassociated,
                so a screen reader only heard the aria-label. */}
            <label htmlFor="issue-description" className="flex items-baseline justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-text-tertiary">
              <span>Detailed description</span>
              <span className={`text-[10px] font-normal ${description.length > 1800 ? 'text-status-progress' : ''}`}>
                {description.length}/2000
              </span>
            </label>
            <textarea
              id="issue-description"
              name="description"
              required
              rows={4}
              maxLength={2000}
              placeholder="Describe the issue, nearby landmarks, or anything that helps the field team find it."
              value={description}
              onChange={e => { setDescription(e.target.value); setDescriptionMissing(false); }}
              aria-describedby="issue-description-hint"
              // text-base (16px) prevents iOS Safari from zooming the page on focus
              className="focus-ring w-full rounded border border-border-default bg-panel-card p-3 text-base text-foreground placeholder:text-text-quaternary sm:text-sm"
            />
            <p id="issue-description-hint" className="text-caption text-text-quaternary">
              A sentence or two is enough. Mention a landmark if it helps.
            </p>
            {descriptionMissing && (
              <p role="alert" className="text-caption text-status-escalated">Add a short description before going on.</p>
            )}
          </div>

          {/* Voice Note */}
          <div className="flex items-center justify-between p-4 bg-panel-card border border-border-default rounded">
            <div className="flex items-center space-x-3">
              <Mic className={voice.recording ? "text-status-escalated animate-pulse" : (voice.blobUrl ? "text-brand-lime" : "text-text-tertiary")} size={18} />
              <div className="flex flex-col">
                <h2 className="text-xs font-semibold">Voice Note</h2>
                <span className="text-[10px] text-text-tertiary font-mono">
                  {!voice.supported
                    ? 'Not supported in this browser'
                    : voice.starting
                      ? 'Waiting for the microphone…'
                      : voice.recording
                      ? `Recording... ${voice.duration}s (up to ${MAX_RECORDING_SECONDS}s)`
                      : voice.blobUrl
                      ? `Recorded (${voice.duration}s)`
                      : 'Describe the issue verbally'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {voice.blobUrl && (
                <>
                  <button
                    type="button"
                    onClick={voice.playing ? voice.stopPlayback : voice.playRecording}
                    aria-label={voice.playing ? 'Stop playback' : 'Play recording'}
                    className={`focus-ring px-2 py-1.5 rounded text-[10px] font-mono border ${
                      voice.playing
                        ? 'bg-brand-soft border-brand-lime text-brand-lime'
                        : 'bg-background border-border-default text-text-tertiary'
                    }`}
                  >
                    {voice.playing ? '⏹' : '▶'}
                  </button>
                  <button
                    type="button"
                    onClick={voice.clearRecording}
                    aria-label="Clear voice recording"
                    className="focus-ring px-2 py-1.5 rounded text-[10px] font-mono bg-background border border-border-default text-text-tertiary hover:text-foreground"
                  >
                    ✕
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={voice.recording ? voice.stopRecording : voice.startRecording}
                disabled={!voice.supported || voice.starting}
                className={`focus-ring px-3 py-1.5 rounded text-[10px] font-mono border ${
                  voice.recording
                    ? 'bg-status-escalated/10 border-status-escalated text-status-escalated'
                    : voice.blobUrl
                      ? 'bg-brand-soft border-brand-lime text-brand-lime'
                      : 'bg-background border-border-default text-text-tertiary hover:border-border-hover'
                }`}
              >
                {voice.recording ? 'Stop' : voice.blobUrl ? 'Re-record' : 'Record'}
              </button>
            </div>
          </div>
          {voice.error && <p className="text-status-escalated text-[10px] font-mono">{voice.error}</p>}

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-border-default">
            <button
              type="button"
              aria-label="Previous step: evidence"
              onClick={() => goToStep(1)}
              className="focus-ring -my-2 inline-flex min-h-[44px] items-center rounded-md px-2 font-mono text-xs text-text-tertiary hover:text-foreground"
            >
              ← Back
            </button>
            <button
              type="button"
              aria-label="Next step: location"
              onClick={() => {
                if (!description.trim()) setDescriptionMissing(true);
                else goToStep(3);
              }}
              className="focus-ring inline-flex min-h-[44px] items-center justify-center rounded-lg bg-brand-lime px-6 font-semibold text-sm text-background hover:bg-brand-lime-hover"
            >
              Next: location →
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-6">
          <div className="space-y-1">
            <label className="block text-xs font-mono uppercase tracking-wider text-text-tertiary">Pin Location</label>
            <p className="text-[10px] text-text-tertiary">Click the map, drag the marker, or use GPS to select the exact location.</p>
          </div>

          {photo?.latitude != null && photo.longitude != null && (
            insideCity(photo.latitude, photo.longitude) ? (
              <button type="button" onClick={usePhotoLocation} className="focus-ring rounded border border-border-default px-3 py-2 text-xs hover:border-border-hover">
                Use the photo&rsquo;s location
              </button>
            ) : (
              <p className="text-caption text-text-tertiary">Your photo was taken outside {CITY_NAME}, so its location is not offered.</p>
            )
          )}

          <MapPicker
            value={locationConfirmed ? { latitude, longitude, address } : undefined}
            onChange={handleLocationChange}
          />

          {!locationConfirmed && (
            <p className="text-[10px] font-mono text-status-escalated" role="status">
              ⚠ Location not confirmed yet — click the map or use GPS to pin your exact location before submitting.
            </p>
          )}

          {outsideCity && (
            <p role="alert" className="text-caption text-status-escalated">
              This pin is outside {CITY_NAME}. UrbanPulse only handles problems inside the city, so move the pin to where the problem is.
            </p>
          )}

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-border-default">
            <button
              type="button"
              aria-label="Previous step: details"
              onClick={() => goToStep(2)}
              className="focus-ring -my-2 inline-flex min-h-[44px] items-center rounded-md px-2 font-mono text-xs text-text-tertiary hover:text-foreground"
            >
              ← Back
            </button>
            <button
              type="button"
              aria-label="Submit report"
              disabled={submitting || outsideCity}
              onClick={() => handleSubmit()}
              className={`focus-ring inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-6 text-sm font-semibold ${
                submitting
                  ? 'cursor-not-allowed bg-surface-elevated text-text-quaternary'
                  : 'bg-brand-lime text-background hover:bg-brand-lime-hover'
              }`}
            >
              {submitting ? (
                <span role="status" aria-live="polite" className="flex items-center gap-1.5">
                  <Loader className="animate-spin" size={14} />
                  <span>Submitting…</span>
                </span>
              ) : (
                <span>Submit report</span>
              )}
            </button>
          </div>

          {((mediaError && attachment) || voiceError) && (
            <div
              role="alert"
              className="mt-4 space-y-2 rounded-lg border border-status-progress/30 bg-status-progress/10 p-3"
            >
              <p className="text-body-sm font-medium text-status-progress">
                {mediaError && attachment ? 'Your file' : 'Your voice note'} did not upload.
              </p>
              {mediaError && attachment && <p className="text-caption text-text-secondary">{mediaError}</p>}
              {voiceError && <p className="text-caption text-text-secondary">{voiceError}</p>}
              <div className="flex gap-2">
                <button type="button" disabled={submitting} onClick={() => handleSubmit()} className="focus-ring rounded border border-border-default px-3 py-1.5 text-xs">
                  Try again
                </button>
                <button type="button" disabled={submitting} onClick={() => handleSubmit(true)} className="focus-ring rounded border border-border-default px-3 py-1.5 text-xs">
                  Submit without it
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
