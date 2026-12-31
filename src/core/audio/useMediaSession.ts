// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react';
import { usePlayerStore } from '../../store/playerStore';
import { audioSeekTo, audioTogglePlayback } from './audioEngine';
import { getGlobalAudio } from './audioRef';

const SKIP_SECONDS = 10;
// iPhone and iPad show either ten-second skips or next and previous, not both.
// Next and previous matter more for music, so the skips are not asked for there.
const onApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** What is heard, which the store can be a moment behind. */
function isSounding(): boolean {
  const { currentTrack, isPlaying } = usePlayerStore.getState();
  // YouTube and video have players of their own, which report to the store.
  if (!currentTrack || currentTrack.sourceType === 'youtube' || currentTrack.mediaKind === 'video') return isPlaying;
  const audio = getGlobalAudio();
  return audio ? !audio.paused : isPlaying;
}

function seekToSecond(second: number): void {
  const { duration } = usePlayerStore.getState();
  if (duration > 0 && Number.isFinite(second)) audioSeekTo((Math.min(duration, Math.max(0, second)) / duration) * 100);
}

export function useMediaSession(): void {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playNext = usePlayerStore((s) => s.playNext);
  const playPrevious = usePlayerStore((s) => s.playPrevious);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title:  currentTrack.title  || 'Unknown title',
      artist: currentTrack.artist || 'Unknown artist',
      album:  currentTrack.album  || '',
      artwork: currentTrack.albumArt
        ? [{ src: currentTrack.albumArt }]
        : [],
    });

    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      // Asked to play, it never pauses, and the other way round.
      ['play',         () => { if (!isSounding()) void audioTogglePlayback(); }],
      ['pause',        () => { if (isSounding()) void audioTogglePlayback(); }],
      ['nexttrack',    () => playNext()],
      ['previoustrack',() => playPrevious()],
      ['seekto',       (d) => { if (d.seekTime !== undefined) seekToSecond(d.seekTime); }],
    ];
    if (!onApplePhone()) {
      handlers.push(
        ['seekbackward', (d) => seekToSecond(usePlayerStore.getState().currentTime - (d.seekOffset ?? SKIP_SECONDS))],
        ['seekforward',  (d) => seekToSecond(usePlayerStore.getState().currentTime + (d.seekOffset ?? SKIP_SECONDS))],
      );
    }

    handlers.forEach(([action, handler]) => {
      try { navigator.mediaSession.setActionHandler(action, handler); }
      catch { /* unsupported action — ignore */ }
    });

    return () => {
      handlers.forEach(([action]) => {
        try { navigator.mediaSession.setActionHandler(action, null); }
        catch { /* ignore */ }
      });
    };
  }, [playNext, playPrevious]);

  // Where the song is, for the bar on the lock screen. Watched outside React so
  // that the app is not drawn again several times a second.
  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    let last = '';
    const tell = ({ currentTime, duration }: { currentTime: number; duration: number }) => {
      const known = Number.isFinite(duration) && duration > 0;
      const position = known ? Math.min(duration, Math.max(0, currentTime)) : 0;
      const now = known ? `${duration}:${Math.floor(position)}` : '';
      if (now === last) return;
      last = now;
      try { navigator.mediaSession.setPositionState(known ? { duration, position, playbackRate: 1 } : undefined); }
      catch { /* a browser that will not take it keeps its own guess */ }
    };
    tell(usePlayerStore.getState());
    return usePlayerStore.subscribe(tell);
  }, []);
}
