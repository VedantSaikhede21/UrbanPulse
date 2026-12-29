import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as T from 'three';
import { latLng } from 'leaflet';
import { SameSpot } from '../../components/app/SameSpot';
import { addressLines } from '../../components/app/cards';
import { KINDS, UNSORTED, guessKind, kindOf } from '../../components/app/kinds';
import { MotionButton, OnCard, useDesk } from '../../components/desk/Desk';
import { blankSide, handSize, loadPicture, photoSide, wordSide, writtenSide } from '../../components/desk/paper';
import { ease, turn } from '../../components/desk/places';
import { Card, pen } from '../../components/desk/things';
import { MapPicker, type LocationData } from '../../components/ui/MapPicker';
import { Modal, Notice, plainButton } from '../../components/ui/kit';
import { useToast } from '../../components/ui/Toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { MAX_RECORDING_SECONDS, recordingExtension, useMediaRecorder } from '../../hooks/useMediaRecorder';
import { apiFetch, apiUpload } from '../../lib/api';
import { CITY_CENTER, CITY_NAME, CITY_RADIUS_METERS } from '../../lib/city';
import { t } from '../../lib/i18n';
import { ACCEPT_STRING, getFileKind, isHeic, toJpeg, validateFile, type FileKind } from '../../utils/file';
import { formatCoordinates, reverseGeocode } from '../../utils/location';

const MAX_MB = 20;
const MAX_WORDS = 2000;

interface Uploaded {
  key: string;
  latitude?: number | null;
  longitude?: number | null;
}

interface Attachment { file: File; kind: FileKind; picture: HTMLImageElement | null }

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

const insideCity = (lat: number, lng: number): boolean => latLng(lat, lng).distanceTo(CITY_CENTER) <= CITY_RADIUS_METERS;

/** A chosen file as something that can be sent, with its picture where it has one. */
async function readFile(chosen: File): Promise<Attachment | string> {
  const file = isHeic(chosen) ? await toJpeg(chosen) : chosen;
  if (!file) return t('This browser cannot read HEIC photos. Save it as a JPG and add it again.');
  const check = validateFile(file, MAX_MB);
  if (!check.valid) return check.error ?? t('That file cannot be used.');
  const kind = getFileKind(file.type);
  if (kind === 'video' || kind === 'audio') return { file, kind, picture: null };
  const url = URL.createObjectURL(file);
  try {
    return { file, kind, picture: await loadPicture(url) };
  } catch {
    return t('This picture could not be opened.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const attachedSide = ({ file, kind, picture }: Attachment) =>
  picture ? photoSide(picture) : wordSide(kind === 'audio' ? t('A sound file') : t('A video'), file.name);

const PHOTO = [2.55, 1.34, 0.07, turn(0, 0, 7)] as const;
const LETTER = [2.05, -0.45, 0.17, turn(1.5, -1, -5)] as const;

/** A report is written on the back of a postcard. The photo is its front. */
export const ReportIssue: React.FC = () => {
  useDocumentTitle('Report a problem');
  const navigate = useNavigate();
  const { toast } = useToast();
  const { world, flat } = useDesk();
  // A link may already say what is broken.
  const [params] = useSearchParams();
  const asked = params.get('kind');
  const [chosenKind, setChosenKind] = useState(() => KINDS.find(k => k.id === asked)?.category ?? '');
  const [words, setWords] = useState('');
  const [place, setPlace] = useState<LocationData | null>(null);
  const [placing, setPlacing] = useState(false);
  const [attached, setAttached] = useState<Attachment | null>(null);
  const [photo, setPhoto] = useState<Uploaded | null>(null);
  const [fileProblem, setFileProblem] = useState('');
  const [uploadProblem, setUploadProblem] = useState('');
  const [voiceProblem, setVoiceProblem] = useState('');
  const [missing, setMissing] = useState('');
  const [stage, setStage] = useState<'writing' | 'sending' | 'away'>('writing');
  const voice = useMediaRecorder();

  const picker = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const photoUpload = useRef<{ file: File; result: Promise<Uploaded> } | null>(null);
  const voiceUpload = useRef<{ url: string; result: Promise<Uploaded> } | null>(null);
  const cards = useRef<{ photo: Card; letter: Card; pen: T.Group } | null>(null);
  const [letter, setLetter] = useState<Card | null>(null);

  const category = chosenKind || guessKind(words)?.category || null;
  const outside = !!place && !insideCity(place.latitude, place.longitude);

  /* ---------- the desk ---------- */

  useEffect(() => {
    if (!world) return;
    const group = world.stage('write');
    const lie = new Card(blankSide(), null, 1, 0.12).lay(...PHOTO);
    const write = new Card(writtenSide(), null, 1.12, 0.03).lay(...LETTER);
    const tool = pen(new T.Vector3(-0.62, -0.85, 0.1), new T.Vector3(0.03, 1.05, 0.1));
    group.add(lie, write, tool);
    cards.current = { photo: lie, letter: write, pen: tool };
    setLetter(write);
    world.go('write').then(() => { if (matchMedia('(pointer: fine)').matches) text.current?.focus({ preventScroll: true }); });
    return () => { cards.current = null; };
  }, [world]);

  // A new photo drops on to the desk from above.
  useEffect(() => {
    const card = cards.current?.photo;
    if (!world || !card) return;
    card.show(attached ? attachedSide(attached) : blankSide());
    world.wake();
    if (!attached) return;
    const [x, y, z, q] = PHOTO;
    card.lay(x + 2, y + 4, 1.5, q);
    world.move(card, new T.Vector3(x, y, z), q, 0.8, { curve: t => 1 - (1 - t) ** 4 });
  }, [world, attached]);

  /** The photo slides under the letter, the card turns over and leaves for the post. */
  const flyAway = async () => {
    const all = cards.current;
    if (!world || !all || !world.motion) return;
    all.letter.show(writtenSide({ text: words, to: [kindOf(category ?? UNSORTED).name, ...addressLines('', place?.address).slice(1)] }));
    all.letter.show(attached ? attachedSide(attached) : wordSide(words, ''), 'back');
    await world.move(all.photo, all.letter.position.clone().setZ(0.1), all.letter.quaternion.clone(), 0.55);
    all.photo.visible = false;
    await world.move(all.letter, new T.Vector3(1.3, 0.1, 2.4), turn(0, 180, 0).premultiply(turn(0, 0, -5)), 0.9, { curve: ease });
    world.move(all.letter, new T.Vector3(-7, 9, 7), turn(-30, 180, 25), 1.6, { curve: t => t * t });
    await world.wait(0.35);
  };

  /* ---------- the photo ---------- */

  // Uploaded as soon as it is chosen: a failure shows while it can still be
  // fixed, and the photo's own location is there when the place is asked for.
  const startUpload = useCallback((file: File) => {
    const result = uploadMedia(file);
    photoUpload.current = { file, result };
    setUploadProblem('');
    result.then(
      uploaded => { if (photoUpload.current?.result === result) setPhoto(uploaded); },
      (err: Error) => { if (photoUpload.current?.result === result) setUploadProblem(err.message); },
    );
    return result;
  }, []);

  const choose = async (file?: File) => {
    if (!file || stage !== 'writing') return;
    const read = await readFile(file);
    if (typeof read === 'string') {
      setFileProblem(read);
      return;
    }
    setFileProblem('');
    setPhoto(null);
    setAttached(read);
    startUpload(read.file);
  };

  const removePhoto = () => {
    photoUpload.current = null;
    setAttached(null);
    setPhoto(null);
    setUploadProblem('');
    setFileProblem('');
  };

  /* ---------- the place ---------- */

  const changePlace = useCallback((next: LocationData) => {
    setPlace(next);
    setMissing('');
  }, []);

  /** Puts the pin there, and the address as soon as it is known. */
  const placeAt = useCallback(async (latitude: number, longitude: number) => {
    const point = { latitude, longitude };
    changePlace(point);
    const address = await reverseGeocode(point.latitude, point.longitude);
    if (address) setPlace(now => (now?.latitude === point.latitude && now.longitude === point.longitude ? { ...point, address } : now));
  }, [changePlace]);

  const usePhotoPlace = () => {
    if (photo?.latitude != null && photo.longitude != null) placeAt(photo.latitude, photo.longitude);
  };

  // A building chosen on the city map comes along as `?at=latitude,longitude`.
  const at = params.get('at');
  useEffect(() => {
    const [latitude, longitude] = (at ?? '').split(',').map(parseFloat);
    if (Number.isFinite(latitude) && Number.isFinite(longitude) && insideCity(latitude, longitude)) placeAt(latitude, longitude);
  }, [at, placeAt]);

  /* ---------- sending ---------- */

  const send = async (withoutFailed: boolean): Promise<string | null> => {
    let mediaKey: string | null = null;
    let voiceKey: string | null = null;
    let failed = false;

    if (attached) {
      try {
        const current = photoUpload.current;
        // A failed upload is tried again on each try.
        mediaKey = (await (current && !uploadProblem ? current.result : startUpload(attached.file))).key;
      } catch (err) {
        setUploadProblem((err as Error).message);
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
        setVoiceProblem('');
      } catch (err) {
        voiceUpload.current = null;
        setVoiceProblem((err as Error).message);
        failed = true;
      }
    }
    if (failed && !withoutFailed) {
      toast({ type: 'error', title: t('An attachment did not upload'), message: t('Nothing has been sent yet. Try again, or submit without it.') });
      return null;
    }
    // A sound file is a voice note, unless one was recorded.
    if (attached?.kind === 'audio' && !voice.blob) {
      voiceKey = mediaKey;
      mediaKey = null;
    }

    try {
      const res = await apiFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category: chosenKind || UNSORTED,
          severity: 'medium',
          description: words.trim(),
          latitude: place!.latitude,
          longitude: place!.longitude,
          original_media_url: mediaKey,
          voice_note_url: voiceKey,
          status: 'reported',
          priority_score: 2,
          priority_reason: '',
        }),
      });
      if (res.ok) return (await res.json()).id;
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
    return null;
  };

  const post = async (withoutFailed = false) => {
    if (stage !== 'writing') return;
    if (!words.trim()) {
      setMissing(t('Write a few words on the card first.'));
      text.current?.focus();
      return;
    }
    if (!place || outside) {
      setPlacing(true);
      return;
    }
    voice.stopRecording();
    voice.stopPlayback();
    setMissing('');
    setStage('sending');
    const id = await send(withoutFailed);
    if (!id) {
      setStage('writing');
      return;
    }
    setStage('away');
    await flyAway();
    navigate('/citizen/postcards', { state: { posted: id } });
  };

  /* ---------- the page ---------- */

  const onCanvas = (e: React.MouseEvent) => !(e.target as Element).closest('a, button, input, select, textarea');
  const overPhoto = (e: React.MouseEvent) => !!cards.current && stage === 'writing' && onCanvas(e) && world?.cardAt(e, [cards.current.photo, cards.current.letter]) === cards.current.photo;

  const [, street, area] = addressLines('', place?.address ?? (place ? formatCoordinates(place.latitude, place.longitude) : ''));
  const guessed = guessKind(words);
  const failed = !!uploadProblem || !!voiceProblem;
  const recordingState = voice.starting ? t('Waiting for the microphone…')
    : voice.recording ? t('Recording, {n} of {max} seconds', { n: voice.duration, max: MAX_RECORDING_SECONDS })
    : voice.blobUrl ? t('Voice note, {n} seconds', { n: voice.duration }) : '';

  return (
    <div
      className="desk"
      onClick={e => { if (overPhoto(e)) picker.current?.click(); }}
      onMouseMove={e => { e.currentTarget.style.cursor = overPhoto(e) ? 'pointer' : ''; }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}
    >
      <section className="desk-say desk-in" data-away={stage === 'away'}>
        <h1>{t('Write to your city')}</h1>
        <p className="lead">{t('Your photo is the front. Say anything on the back.')}</p>
        <div>
          <div className="desk-acts">
            <button type="button" className="desk-go" disabled={stage !== 'writing'} aria-busy={stage === 'sending'} onClick={() => post()}>{stage === 'sending' ? t('Sending…') : t('Post it')}</button>
            {failed && <button type="button" className="desk-link" disabled={stage !== 'writing'} onClick={() => post(true)}>{t('Send without it')}</button>}
          </div>
          <div aria-live="polite">
            {[missing, fileProblem, uploadProblem && `${t('Your file did not upload')}. ${uploadProblem}`, voiceProblem && `${t('Your voice note did not upload')}. ${voiceProblem}`, voice.error]
              .filter(Boolean).map(problem => <p key={problem as string} className="desk-warn">{problem}</p>)}
          </div>
        </div>
      </section>

      <OnCard card={letter} hidden={stage === 'away'} paper={writtenSide}>
        <label className="sr-only" htmlFor="issue-description">{t('What is wrong? Say it in your own words')}</label>
        <textarea
          ref={text} id="issue-description" name="description" className="desk-hand desk-words" maxLength={MAX_WORDS} required readOnly={stage !== 'writing'}
          placeholder={t('What is wrong? Say it in your own words')} style={{ fontSize: handSize(words || ' ') }}
          value={words} onChange={e => { setWords(e.target.value); setMissing(''); }}
        />
        <select aria-label={t('Who should get it')} className="desk-hand desk-address" style={{ top: 660 }} value={chosenKind} disabled={stage !== 'writing'} onChange={e => setChosenKind(e.target.value)}>
          <option value="">{guessed ? t('To: {team} team', { team: t(guessed.name) }) : t('To: the right team')}</option>
          {KINDS.map(k => <option key={k.id} value={k.category}>{t('To: {team} team', { team: t(k.name) })}</option>)}
        </select>
        <button type="button" className="desk-hand desk-address" style={{ top: 764 }} disabled={stage !== 'writing'} onClick={() => setPlacing(true)}>{street || t('Where is it?')}</button>
        <button type="button" className="desk-hand desk-address" style={{ top: 868 }} disabled={stage !== 'writing'} tabIndex={-1} aria-hidden="true" onClick={() => setPlacing(true)}>{street ? area : t('Press to show us')}</button>
      </OnCard>

      <div className="desk-foot desk-in max-w-[92vw] md:max-w-[39vw]" data-away={stage === 'away'}>
        <button type="button" className="desk-link" onClick={() => picker.current?.click()}>{attached ? t('Use another photo') : t('Add a photo')}</button>
        {attached && <button type="button" className="desk-link" onClick={removePhoto}>{t('Take it off')}</button>}
        {voice.supported && (
          <button type="button" className="desk-link" disabled={voice.starting} onClick={voice.recording ? voice.stopRecording : voice.startRecording}>
            {voice.recording ? t('Stop recording') : voice.blobUrl ? t('Record again') : t('Add your voice')}
          </button>
        )}
        {recordingState && <span role="status" className="py-[0.5em]">{recordingState}</span>}
        {voice.blobUrl && !voice.recording && (
          <>
            <button type="button" className="desk-link" onClick={voice.playing ? voice.stopPlayback : voice.playRecording}>{voice.playing ? t('Stop') : t('Play')}</button>
            <button type="button" className="desk-link" onClick={voice.clearRecording}>{t('Delete')}</button>
          </>
        )}
        {attached && !uploadProblem && <span role="status" className="py-[0.5em]">{photo ? t('Uploaded and ready.') : t('Uploading…')}</span>}
        {words.length > MAX_WORDS - 200 && <span className="tnum py-[0.5em]">{t('{n} of 2000', { n: words.length })}</span>}
        <MotionButton />
      </div>
      {flat && !attached && <span className="sr-only">{t('Your photo is the front. Say anything on the back.')}</span>}
      <input ref={picker} type="file" accept={ACCEPT_STRING} hidden aria-label={t('Add a photo')} onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />

      {placing && (
        <Modal side title={t('Where is it?')} onClose={() => setPlacing(false)}>
          <div className="app space-y-5 !bg-transparent">
            {photo?.latitude != null && photo.longitude != null && (
              insideCity(photo.latitude, photo.longitude)
                ? <Notice title={t('Your photo knows where it was taken')} action={<button type="button" onClick={usePhotoPlace} className={plainButton}>{t('Use that place')}</button>}>{t('You can still move the pin afterwards.')}</Notice>
                : <p className="text-muted">{t('Your photo was taken outside {city}, so its place is not offered.', { city: CITY_NAME })}</p>
            )}
            <MapPicker value={place ?? undefined} onChange={changePlace} />
            {outside && <Notice late role="alert" title={t('This pin is outside {city}', { city: CITY_NAME })}>{t('UrbanPulse only handles problems inside the city. Move the pin to where the problem is.')}</Notice>}
            {place && !outside && <SameSpot category={category} latitude={place.latitude} longitude={place.longitude} />}
            <button type="button" className={`btn btn-main w-full ${place ? 'sticky -bottom-3 z-[1100]' : ''}`} disabled={!place || outside} onClick={() => setPlacing(false)}>{t('Put it on the card')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};
