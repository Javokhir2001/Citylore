'use client';

import { useEffect, useRef, useState } from 'react';

export function WalkingGuide() {
  const video = useRef<HTMLVideoElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const element = video.current;
    setEnabled(!preference.matches);
    setPlaying(!preference.matches);
    function onPreferenceChange(event: MediaQueryListEvent) {
      if (!event.matches) return;
      element?.pause();
      setEnabled(false);
      setPlaying(false);
      setReady(false);
    }
    preference.addEventListener('change', onPreferenceChange);
    return () => {
      preference.removeEventListener('change', onPreferenceChange);
      element?.pause();
    };
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element || !ready || !playing) {
      element?.pause();
      return;
    }
    let cancelled = false;
    void element.play().catch(() => {
      if (!cancelled) setPlaying(false);
    });
    return () => { cancelled = true; element.pause(); };
  }, [ready, playing]);

  function toggle() {
    setEnabled(true);
    setPlaying(!playing);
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
          src={enabled ? '/illustrations/walking-guide.mp4' : undefined}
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
