import { useState, useCallback, useEffect, useRef } from 'react';

interface MediaRecorderState {
  recording: boolean;
  starting: boolean;
  duration: number;
  blobUrl: string | null;
  blob: Blob | null;
  playing: boolean;
  error: string | null;
  supported: boolean;
}

export const MAX_RECORDING_SECONDS = 180;

// The AI reads ogg and mp4/AAC sound but does not list webm, so webm is what we
// fall back to when a browser can record nothing else.
const PREFERRED_TYPES = [
  'audio/ogg;codecs=opus',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
];

/** File extension matching a recording's type, so the server accepts it. */
export function recordingExtension(mime: string): string {
  if (mime.startsWith('audio/ogg')) return 'ogg';
  if (mime.startsWith('audio/mp4')) return 'm4a';
  return 'webm';
}

function microphoneError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access is blocked. Allow it from the icon in the address bar, then press Record again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No microphone was found. Connect one, then press Record again.';
  }
  if (name === 'NotReadableError') {
    return 'The microphone is in use by another app. Close it, then press Record again.';
  }
  return 'Could not start recording. You can type the details instead.';
}

export function useMediaRecorder() {
  const [state, setState] = useState<MediaRecorderState>({
    recording: false,
    starting: false,
    duration: 0,
    blobUrl: null,
    blob: null,
    playing: false,
    error: null,
    supported: typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
  });

  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);

  const stopPlayback = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setState(prev => ({ ...prev, playing: false }));
  }, []);

  const discardUrl = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorder.current?.state === 'recording') mediaRecorder.current.stop();
  }, []);

  const startRecording = useCallback(async () => {
    // A second click while the permission prompt is open must not open a second microphone.
    if (busy.current) return;
    busy.current = true;
    stopPlayback();
    setState(prev => ({ ...prev, starting: true, error: null }));
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tracks = stream.getTracks();
      const release = () => tracks.forEach(t => t.stop());
      if (!mounted.current) {
        release();
        return;
      }
      const mimeType = PREFERRED_TYPES.find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      const startedAt = Date.now();

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        release();
        clearInterval(timer.current);
        busy.current = false;
        if (!mounted.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
        if (blob.size === 0) {
          setState(prev => ({ ...prev, recording: false, error: 'Nothing was recorded. Please try again.' }));
          return;
        }
        urlRef.current = URL.createObjectURL(blob);
        setState(prev => ({ ...prev, recording: false, blobUrl: urlRef.current, blob }));
      };

      mediaRecorder.current = recorder;
      recorder.start();
      discardUrl();
      timer.current = setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        setState(prev => ({ ...prev, duration: seconds }));
        if (seconds >= MAX_RECORDING_SECONDS) stopRecording();
      }, 500);
      setState(prev => ({ ...prev, starting: false, recording: true, duration: 0, blobUrl: null, blob: null }));
    } catch (err) {
      stream?.getTracks().forEach(t => t.stop());
      busy.current = false;
      setState(prev => ({ ...prev, starting: false, recording: false, error: microphoneError(err) }));
    }
  }, [discardUrl, stopPlayback, stopRecording]);

  const playRecording = useCallback(() => {
    if (!urlRef.current) return;
    audioRef.current?.pause();
    const audio = new Audio(urlRef.current);
    audioRef.current = audio;
    const done = () => setState(prev => ({ ...prev, playing: false }));
    audio.onended = done;
    audio.play().catch(() => {
      done();
      setState(prev => ({ ...prev, error: 'This browser could not play the recording back.' }));
    });
    setState(prev => ({ ...prev, playing: true }));
  }, []);

  const clearRecording = useCallback(() => {
    stopPlayback();
    discardUrl();
    setState(prev => ({ ...prev, blobUrl: null, blob: null, duration: 0, error: null }));
  }, [discardUrl, stopPlayback]);

  // Leaving the page must release the microphone and the recording.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearInterval(timer.current);
      stopRecording();
      audioRef.current?.pause();
      discardUrl();
    };
  }, [discardUrl, stopRecording]);

  return {
    ...state,
    startRecording,
    stopRecording,
    playRecording,
    stopPlayback,
    clearRecording,
  };
}
