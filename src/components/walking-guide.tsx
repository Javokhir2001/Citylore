'use client';

import { useEffect, useRef, useState } from 'react';

export function WalkingGuide() {
  const video = useRef<HTMLVideoElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const playbackRequest = useRef(0);

  function startPlayback() {
    const element = video.current;
    if (!element) return;
    const request = ++playbackRequest.current;
    // iPhone WebKit must receive play() in the tap handler, even before canplay.
    // Assign the source synchronously for reduced-motion/cold-start playback.
    element.muted = true;
    if (!element.src) element.src = '/illustrations/walking-guide.mp4';
    setEnabled(true);
    setPlaying(true);
    void element.play().catch(() => {
      if (request === playbackRequest.current) setPlaying(false);
    });
  }

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const element = video.current;
    if (!preference.matches) startPlayback();
    function onPreferenceChange(event: MediaQueryListEvent) {
      if (!event.matches) return;
      ++playbackRequest.current;
      element?.pause();
      element?.removeAttribute('src');
      element?.load();
      setEnabled(false);
      setPlaying(false);
      setReady(false);
    }
    preference.addEventListener('change', onPreferenceChange);
    return () => {
      ++playbackRequest.current;
      preference.removeEventListener('change', onPreferenceChange);
      element?.pause();
    };
  }, []);

  function toggle() {
    if (playing) {
      ++playbackRequest.current;
      video.current?.pause();
      setPlaying(false);
    } else {
      startPlayback();
    }
  }

  return (
    <div
      className="mt-5 w-full max-w-[320px] compact:[@media(max-height:650px)]:mt-3 compact:[@media(max-height:650px)]:max-w-[200px]"
      data-walking-guide
    >
      <div className="relative aspect-[2/1] w-full">
        <img
          className="block h-full w-full"
          src="/illustrations/walking-guide-poster.png"
          width={960}
          height={480}
          alt=""
        />
        <video
          ref={video}
          className={`absolute inset-0 h-full w-full ${ready ? 'opacity-100' : 'opacity-0'}`}
          // Source is assigned by startPlayback, not by a later React commit.
          // Reassigning src after a tap can abort WebKit's pending play request.
          poster="/illustrations/walking-guide-poster.png"
          width={960}
          height={480}
          muted
          loop
          playsInline
          preload={enabled ? 'auto' : 'none'}
          aria-hidden="true"
          onCanPlay={() => { if (enabled) setReady(true); }}
          onError={() => {
            ++playbackRequest.current;
            video.current?.pause();
            setPlaying(false);
            setReady(false);
          }}
        />
      </div>
      <button
        type="button"
        className="min-h-11 min-w-11 rounded-sm px-2 text-xs text-muted hover:text-ink"
        onClick={toggle}
      >
        {playing ? 'Pause animation' : 'Play animation'}
      </button>
    </div>
  );
}
