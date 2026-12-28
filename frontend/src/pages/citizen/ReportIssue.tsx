import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Mic, Play, Square, X } from 'lucide-react';
import { apiFetch, apiUpload } from '../../lib/api';
import { MapPicker, type LocationData } from '../../components/ui/MapPicker';
import { FileUpload, type FileData } from '../../components/ui/FileUpload';
import { Button } from '../../components/ui/Button';
import { SameSpot } from '../../components/app/SameSpot';
import { Scene } from '../../components/app/Scene';
import { KINDS, kindOf } from '../../components/app/kinds';
import { Notice, plainButton } from '../../components/ui/kit';
import { useToast } from '../../components/ui/Toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { MAX_RECORDING_SECONDS, recordingExtension, useMediaRecorder } from '../../hooks/useMediaRecorder';
import { CITY_CENTER, CITY_NAME, CITY_RADIUS_METERS } from '../../lib/city';
import { t } from '../../lib/i18n';
import { reverseGeocode } from '../../utils/location';
import { latLng } from 'leaflet';

type Step = 1 | 2 | 3;

const STEPS = ['Photo', 'Details', 'Place'];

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
    throw new Error(t('We could not reach the server. Check your connection.'));
  }
  if (res.ok) return res.json();
  if (res.status === 401) throw new Error(t('Your sign-in has expired. Sign in again.'));
  if (res.status === 413) throw new Error(t('That file is too large.'));
  if (res.status === 429) throw new Error(t('Too many uploads in a row. Wait a minute and try again.'));
  const detail = (await res.json().catch(() => null))?.detail;
  throw new Error(typeof detail === 'string' ? detail : `The server could not save it (error ${res.status}).`);
}

function insideCity(lat: number, lng: number): boolean {
  return latLng(lat, lng).distanceTo(CITY_CENTER) <= CITY_RADIUS_METERS;
}

export const ReportIssue: React.FC = () => {
  useDocumentTitle('Report a problem');
  const navigate = useNavigate();
  const { toast } = useToast();
  // A tile on the first page already said what is broken.
  const asked = useSearchParams()[0].get('kind');
  const [step, setStep] = useState<Step>(1);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [files, setFiles] = useState<FileData[]>([]);
  const [category, setCategory] = useState(() => KINDS.find(k => k.id === asked)?.category ?? KINDS[0].category);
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
      toast({ type: 'error', title: t('Description required'), message: t('Add a short description of the issue before submitting.') });
      return;
    }
    if (!locationConfirmed) {
      toast({ type: 'error', title: t('Location not confirmed'), message: t('Click the map or use GPS to confirm your location before submitting.') });
      return;
    }
    if (outsideCity) {
      toast({ type: 'error', title: t('This pin is outside {city}', { city: CITY_NAME }), message: t('Move the pin to the place of the problem inside the city.') });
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
      toast({ type: 'error', title: t('An attachment did not upload'), message: t('Nothing has been sent yet. Try again, or submit without it.') });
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
        toast({ type: 'success', title: t('Report submitted'), message: t('We have it. You can follow every step in My reports.') });
        navigate(`/citizen/processing/${created.id}`);
        return true;
      }
      const detail = (await res.json().catch(() => null))?.detail;
      const message = res.status === 401
        ? t('Your sign-in has expired. Sign in again.')
        : res.status === 429
          ? t('Too many reports in a row. Wait a minute and try again.')
          : typeof detail === 'string' ? detail : `The server could not save your report (error ${res.status}).`;
      toast({ type: 'error', title: t('Submission failed'), message });
    } catch {
      toast({ type: 'error', title: t('Network error'), message: t('Could not reach server. Please check your connection.') });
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

  const next = () => {
    if (step === 2 && !description.trim()) {
      setDescriptionMissing(true);
      return;
    }
    goToStep((step + 1) as Step);
  };

  const kind = kindOf(category);

  return (
    <div className="mx-auto grid max-w-[1480px] gap-x-10 gap-y-6 px-4 pb-16 pt-5 md:px-8 lg:min-h-screen lg:pb-0 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
      <aside className="moves relative h-[260px] overflow-hidden rounded-[36px] text-white lg:sticky lg:top-5 lg:h-[calc(100vh-40px)]">
        <Scene key={kind.id} category={category} className="playing absolute inset-0 h-full w-full animate-fade-in bg-forest" />
        <div className="absolute inset-x-7 bottom-6">
          <p className="text-[2.6rem] font-bold leading-none tracking-tight">{t(kind.name)}</p>
          <ol aria-label={t('Steps')} className="mt-4 flex gap-2">
            {STEPS.map((title, i) => (
              <li key={title} aria-current={i + 1 === step ? 'step' : undefined} className="flex-1">
                <button type="button" disabled={i + 1 >= step} onClick={() => goToStep((i + 1) as Step)} className="w-full text-left font-semibold">
                  <span aria-hidden="true" className={`mb-1 block h-3 rounded-full ${i + 1 === step ? 'bg-petal' : i + 1 < step ? 'bg-white' : 'bg-white/25'}`} />{t(title)}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </aside>

      <div className="flex max-w-[860px] flex-col lg:pb-5 lg:pt-6">
        <div className="flex-1 space-y-6">
          {step === 1 && (
            <>
              <div>
                <h1 className="text-[clamp(2.4rem,3.6vw,3.4rem)]">{t('Show us the problem')}</h1>
                <p className="mt-2 text-lg text-muted">{t('Stand a few steps back, so the street around it is in the picture.')}</p>
              </div>
              <FileUpload value={files} onChange={setFiles} maxFiles={1} maxSizeMB={20} multi={false} />
              {attachment && !mediaError && <p role="status" className="text-muted">{photo ? t('Uploaded and ready.') : t('Uploading…')}</p>}
              {mediaError && attachment && (
                <Notice late role="alert" title={t('The file did not upload')} action={<button type="button" onClick={() => startUpload(attachment)} className={plainButton}>{t('Try again')}</button>}>
                  {mediaError}
                </Notice>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <fieldset>
                <legend className="mb-4 text-[clamp(2rem,3vw,2.8rem)] font-bold leading-none tracking-tight">{t('What is it?')}</legend>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {KINDS.map(k => (
                    <label key={k.id} className="cursor-pointer rounded-[28px] p-1.5 text-center transition-colors has-[:checked]:bg-pink has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-forest">
                      <input type="radio" name="category" value={k.category} checked={category === k.category} onChange={() => setCategory(k.category)} className="sr-only" />
                      <Scene category={k.category} close className="aspect-square w-full rounded-[22px]" />
                      <span className="block truncate py-1.5 text-lg font-bold">{t(k.name)}</span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-muted">{t(kind.examples)}</p>
              </fieldset>

              <div>
                <label htmlFor="issue-description" className="mb-2 block text-2xl font-bold tracking-tight">{t('What should the team know?')}</label>
                <textarea
                  id="issue-description" name="description" required rows={4} maxLength={2000}
                  placeholder={t('A big pothole outside the station gate. Bikes swerve around it.')}
                  value={description} onChange={e => { setDescription(e.target.value); setDescriptionMissing(false); }}
                  aria-describedby="issue-description-hint" className="field !rounded-[28px] !py-4 text-lg"
                />
                <p id="issue-description-hint" className="mt-2 flex justify-between gap-4 text-muted">
                  <span>{t('A sentence or two is enough. A landmark helps.')}</span>
                  {description.length > 1800 && <span className="tnum marked">{t('{n} of 2000', { n: description.length })}</span>}
                </p>
                {descriptionMissing && <p role="alert" className="mt-1 w-fit marked">{t('Write a short description before going on.')}</p>}
              </div>

              <div className="tile flex flex-wrap items-center gap-x-5 gap-y-3 !p-4">
                <span className={`grid h-14 w-14 place-items-center rounded-full ${voice.recording ? 'animate-pulse bg-pink' : 'bg-white'}`}><Mic size={24} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl">{t('Or say it')}</h2>
                  <p role="status" className="mt-1 text-muted">
                    {!voice.supported ? t('This browser cannot record sound.')
                      : voice.starting ? t('Waiting for the microphone…')
                      : voice.recording ? t('Recording, {n} of {max} seconds', { n: voice.duration, max: MAX_RECORDING_SECONDS })
                      : voice.blobUrl ? t('Voice note, {n} seconds', { n: voice.duration })
                      : t('Add a voice note, in any language.')}
                  </p>
                </div>
                {voice.blobUrl && !voice.recording && (
                  <>
                    <button type="button" className="btn btn-sm btn-white" onClick={voice.playing ? voice.stopPlayback : voice.playRecording}>
                      {voice.playing ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{voice.playing ? t('Stop') : t('Play')}
                    </button>
                    <button type="button" className="btn btn-sm btn-white" onClick={voice.clearRecording}><X size={15} aria-hidden="true" />{t('Delete')}</button>
                  </>
                )}
                <button type="button" onClick={voice.recording ? voice.stopRecording : voice.startRecording} disabled={!voice.supported || voice.starting} className={`btn ${voice.recording ? 'btn-dark' : 'btn-white'}`}>
                  {voice.recording ? t('Stop recording') : voice.blobUrl ? t('Record again') : t('Record')}
                </button>
                {voice.error && <p role="alert" className="w-full"><span className="marked">{voice.error}</span></p>}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="text-[clamp(2.4rem,3.6vw,3.4rem)]">{t('Where is it?')}</h1>
              {photo?.latitude != null && photo.longitude != null && (
                insideCity(photo.latitude, photo.longitude)
                  ? <Notice title={t('Your photo knows where it was taken')} action={<button type="button" onClick={usePhotoLocation} className={plainButton}>{t('Use that place')}</button>}>{t('You can still move the pin afterwards.')}</Notice>
                  : <p className="text-muted">{t('Your photo was taken outside {city}, so its place is not offered.', { city: CITY_NAME })}</p>
              )}
              {locationConfirmed && !outsideCity && <SameSpot category={category} latitude={latitude} longitude={longitude} />}
              <MapPicker value={locationConfirmed ? { latitude, longitude, address } : undefined} onChange={handleLocationChange} />
              {outsideCity && (
                <Notice late role="alert" title={t('This pin is outside {city}', { city: CITY_NAME })}>{t('UrbanPulse only handles problems inside the city. Move the pin to where the problem is.')}</Notice>
              )}
              {((mediaError && attachment) || voiceError) && (
                <Notice
                  late role="alert"
                  title={mediaError && attachment ? t('Your file did not upload') : t('Your voice note did not upload')}
                  action={(
                    <div className="flex gap-3">
                      <button type="button" disabled={submitting} onClick={() => handleSubmit()} className={plainButton}>{t('Try again')}</button>
                      <button type="button" disabled={submitting} onClick={() => handleSubmit(true)} className={plainButton}>{t('Send without it')}</button>
                    </div>
                  )}
                >
                  {mediaError && attachment ? mediaError : voiceError}
                </Notice>
              )}
            </>
          )}
        </div>

        <div className="sticky bottom-24 z-10 mt-8 flex items-center justify-between gap-4 rounded-[36px] bg-white/90 py-3 backdrop-blur lg:bottom-0 lg:pb-0">
          <button type="button" onClick={() => (step > 1 ? goToStep((step - 1) as Step) : navigate('/citizen'))} className="btn"><ArrowLeft size={20} aria-hidden="true" />{t('Back')}</button>
          {step === 3 && !locationConfirmed && <p role="status" className="ml-auto text-muted">{t('Pin the spot first, then send.')}</p>}
          {step < 3
            ? <button type="button" onClick={next} className="btn btn-main">{step === 1 ? (attachment ? t('Next') : t('Go on without a photo')) : t('Next: the place')}</button>
            : <Button loading={submitting} disabled={outsideCity} onClick={() => handleSubmit()}>{submitting ? t('Sending…') : t('Send the report')}</Button>}
        </div>
      </div>
    </div>
  );
};
