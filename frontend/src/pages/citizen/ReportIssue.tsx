import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, Play, Square, X } from 'lucide-react';
import { apiFetch, apiUpload } from '../../lib/api';
import { MapPicker, type LocationData } from '../../components/ui/MapPicker';
import { FileUpload, type FileData } from '../../components/ui/FileUpload';
import { Button } from '../../components/ui/Button';
import { Notice, Page, plainButton } from '../../components/ui/kit';
import { useToast } from '../../components/ui/Toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { MAX_RECORDING_SECONDS, recordingExtension, useMediaRecorder } from '../../hooks/useMediaRecorder';
import { CITY_CENTER, CITY_NAME, CITY_RADIUS_METERS } from '../../lib/city';
import { reverseGeocode } from '../../utils/location';
import { latLng } from 'leaflet';

type Step = 1 | 2 | 3;

const STEPS: [string, string][] = [
  ['Photo', 'Show us the problem'],
  ['Details', 'Say what is wrong'],
  ['Place', 'Pin the exact spot'],
];

const CATEGORIES = [
  ['Roads & Potholes', 'Potholes, cracks, broken footpaths'],
  ['Water Leak', 'Leaks, burst pipes, no supply'],
  ['Garbage & Sanitation', 'Uncollected waste, blocked drains'],
  ['Streetlight & Electrical', 'Dead lamps, loose wires'],
  ['Signage & Hazards', 'Missing signs, open manholes'],
];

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
  useDocumentTitle('Report a problem');
  const navigate = useNavigate();
  const { toast } = useToast();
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
        toast({ type: 'success', title: 'Report submitted', message: 'We have it. You can follow every step in My reports.' });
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

  const next = () => {
    if (step === 2 && !description.trim()) {
      setDescriptionMissing(true);
      return;
    }
    goToStep((step + 1) as Step);
  };

  return (
    <Page title="Report a problem" lead="It takes about a minute, and you can follow every step after that.">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[230px_minmax(0,1fr)]">
        <ol aria-label="Steps" className="flex gap-6 lg:block">
          {STEPS.map(([title, detail], i) => {
            const number = i + 1;
            const now = number === step;
            const done = number < step;
            return (
              <li key={title} aria-current={now ? 'step' : undefined} className="relative flex-1 pl-9 lg:pb-10">
                {i < STEPS.length - 1 && <span aria-hidden="true" className={`absolute bottom-0 left-[8px] top-3 hidden w-[2.5px] lg:block ${done ? 'bg-forest' : 'bg-line'}`} />}
                <span aria-hidden="true" className={`absolute left-0 top-1 h-[18px] w-[18px] rounded-full ${now ? 'bg-pink ring-[1.5px] ring-ink' : done ? 'bg-forest' : 'bg-paper ring-2 ring-inset ring-sage'}`} />
                {done
                  ? <button type="button" onClick={() => goToStep(number as Step)} className="link text-lg font-semibold">{title}</button>
                  : <p className={`text-lg ${now ? 'font-semibold' : 'text-muted'}`}>{title}</p>}
                <p className="hidden text-sm text-muted lg:block">{detail}</p>
              </li>
            );
          })}
        </ol>

        <div className="max-w-[760px]">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-[1.9rem]">Show us the problem</h2>
              <p className="text-muted">Stand a few steps back, so the street around it is in the picture. If the photo knows where it was taken, we will offer that place.</p>
              <FileUpload value={files} onChange={setFiles} maxFiles={1} maxSizeMB={20} multi={false} />
              {attachment && !mediaError && <p role="status" className="text-muted">{photo ? 'Uploaded and ready.' : 'Uploading…'}</p>}
              {mediaError && attachment && (
                <Notice late role="alert" title="The file did not upload" action={<button type="button" onClick={() => startUpload(attachment)} className={plainButton}>Try again</button>}>
                  {mediaError}
                </Notice>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-9">
              <fieldset>
                <legend className="font-display text-[1.9rem] leading-tight">What kind of problem is it?</legend>
                <div className="mt-4 border-t-[1.5px] border-sage">
                  {CATEGORIES.map(([name, examples]) => (
                    <label key={name} className="grid cursor-pointer grid-cols-[22px_1fr] items-center gap-x-4 border-b border-line px-2 py-3 transition-colors hover:bg-sage/20 has-[:checked]:bg-sage/30 sm:grid-cols-[22px_240px_1fr]">
                      <input type="radio" name="category" value={name} checked={category === name} onChange={() => setCategory(name)} className="h-5 w-5" />
                      <span className="text-lg font-semibold">{name}</span>
                      <span className="col-start-2 text-muted sm:col-start-3">{examples}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <label htmlFor="issue-description" className="mb-3 block font-display text-[1.9rem] leading-tight">What should the crew know?</label>
                <textarea
                  id="issue-description"
                  name="description"
                  required
                  rows={5}
                  maxLength={2000}
                  placeholder="A big pothole outside the station gate. Bikes swerve around it."
                  value={description}
                  onChange={e => { setDescription(e.target.value); setDescriptionMissing(false); }}
                  aria-describedby="issue-description-hint"
                  className="field"
                />
                <p id="issue-description-hint" className="mt-2 flex justify-between gap-4 text-sm text-muted">
                  <span>A sentence or two is enough. A landmark helps.</span>
                  <span className={`tnum ${description.length > 1800 ? 'marked' : ''}`}>{description.length} of 2000</span>
                </p>
                {descriptionMissing && <p role="alert" className="mt-1 w-fit marked">Write a short description before going on.</p>}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-line py-4">
                <Mic size={22} aria-hidden="true" className={voice.recording ? 'animate-pulse' : 'text-forest'} />
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">Or say it</h3>
                  <p role="status" className="text-sm text-muted">
                    {!voice.supported ? 'This browser cannot record sound.'
                      : voice.starting ? 'Waiting for the microphone…'
                      : voice.recording ? <span className="marked">Recording, {voice.duration} of {MAX_RECORDING_SECONDS} seconds</span>
                      : voice.blobUrl ? `Voice note, ${voice.duration} seconds`
                      : 'Add a voice note, in any language.'}
                  </p>
                </div>
                {voice.blobUrl && !voice.recording && (
                  <>
                    <button type="button" className={plainButton} onClick={voice.playing ? voice.stopPlayback : voice.playRecording}>
                      {voice.playing ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{voice.playing ? 'Stop' : 'Play'}
                    </button>
                    <button type="button" className={plainButton} onClick={voice.clearRecording}><X size={15} aria-hidden="true" />Delete</button>
                  </>
                )}
                <button type="button" onClick={voice.recording ? voice.stopRecording : voice.startRecording} disabled={!voice.supported || voice.starting} className={`btn btn-sm ${voice.recording ? 'btn-dark' : ''}`}>
                  {voice.recording ? 'Stop recording' : voice.blobUrl ? 'Record again' : 'Record'}
                </button>
                {voice.error && <p role="alert" className="w-full"><span className="marked">{voice.error}</span></p>}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <h2 className="text-[1.9rem]">Where is it?</h2>
              {photo?.latitude != null && photo.longitude != null && (
                insideCity(photo.latitude, photo.longitude)
                  ? <Notice title="Your photo knows where it was taken" action={<button type="button" onClick={usePhotoLocation} className={plainButton}>Use that place</button>}>You can still move the pin afterwards.</Notice>
                  : <p className="text-muted">Your photo was taken outside {CITY_NAME}, so its place is not offered.</p>
              )}
              <MapPicker value={locationConfirmed ? { latitude, longitude, address } : undefined} onChange={handleLocationChange} />
              {outsideCity && (
                <Notice late role="alert" title={`This pin is outside ${CITY_NAME}`}>UrbanPulse only handles problems inside the city. Move the pin to where the problem is.</Notice>
              )}
              {((mediaError && attachment) || voiceError) && (
                <Notice
                  late role="alert"
                  title={`${mediaError && attachment ? 'Your file' : 'Your voice note'} did not upload`}
                  action={(
                    <div className="flex gap-3">
                      <button type="button" disabled={submitting} onClick={() => handleSubmit()} className={plainButton}>Try again</button>
                      <button type="button" disabled={submitting} onClick={() => handleSubmit(true)} className={plainButton}>Send without it</button>
                    </div>
                  )}
                >
                  {mediaError && attachment ? mediaError : voiceError}
                </Notice>
              )}
            </div>
          )}

          <div className="mt-10 flex items-center justify-between gap-4 border-t border-line pt-6">
            {step > 1 ? <button type="button" onClick={() => goToStep((step - 1) as Step)} className="btn">Back</button> : <span />}
            {step < 3
              ? <button type="button" onClick={next} className="btn btn-main">{step === 1 && !attachment ? 'Go on without a photo' : `Next: ${STEPS[step][0].toLowerCase()}`}</button>
              : <Button loading={submitting} disabled={outsideCity} onClick={() => handleSubmit()}>{submitting ? 'Sending…' : 'Send the report'}</Button>}
          </div>
          {step === 3 && !locationConfirmed && <p role="status" className="mt-3 text-right text-sm text-muted">Pin the spot first, then send.</p>}
        </div>
      </div>
    </Page>
  );
};
