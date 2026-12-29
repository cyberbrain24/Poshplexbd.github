"use client";

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";

export interface Track {
  id: number;
  title: string;
  artist: string;
  audio_url: string;
  cover_url?: string;
  is_active: boolean;
  sort_order: number;
}

interface MusicContextType {
  tracks: Track[];
  currentTrack: Track | null;
  currentIndex: number;
  isPlaying: boolean;
  isLooping: boolean;
  volume: number;
  isMuted: boolean;
  isMinimized: boolean;
  currentTime: number;
  duration: number;
  play: () => void;
  pause: () => void;
  pauseForVideo: () => void;
  resumeAfterVideo: () => void;
  skipNext: () => void;
  skipPrev: () => void;
  toggleLoop: () => void;
  seek: (time: number) => void;
  playTrack: (index: number) => void;
  changeVolume: (v: number) => void;
  toggleMute: () => void;
  toggleMinimize: () => void;
  isVisible: boolean;
  isMusicActive: boolean;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [hasRandomized, setHasRandomized] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.5);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isMinimized, setIsMinimized] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isMusicActive, setIsMusicActive] = useState<boolean>(true);
  
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tracksRef = useRef<Track[]>([]);
  const isLoopingRef = useRef<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  const pausedByVideoRef = useRef<boolean>(false);
  const pathname = usePathname();

  // Sync refs to avoid stale closures in event listeners
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isLoopingRef.current = isLooping;
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping]);

  useEffect(() => {
    let timer: NodeJS.Timeout;

    const startTimer = () => {
      // Defer music configuration & tracks fetching by 7 seconds on initial page load
      // so primary page resources, hero images, and critical scripts load first
      timer = setTimeout(() => {
        fetchTracks();
      }, 7000);
    };

    const fetchTracks = async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
        
        // 1. Check master configuration & active tracks concurrently
        const [configRes, tracksRes] = await Promise.all([
          fetch(`${API}/api/v1/music/config`, { cache: "no-store", signal: controller.signal }).catch(() => null),
          fetch(`${API}/api/v1/music/tracks`, { cache: "no-store", signal: controller.signal }).catch(() => null)
        ]);
        clearTimeout(timeout);

        let activeState = true;
        if (configRes && configRes.ok) {
          const cfg = await configRes.json();
          activeState = Boolean(cfg.is_active);
          setIsMusicActive(activeState);
        }

        if (!activeState) {
          setTracks([]);
          try { sessionStorage.removeItem("poshplex_music_tracks"); } catch { }
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
          }
          return;
        }

        if (tracksRes && tracksRes.ok) {
          const data = await tracksRes.json();
          if (Array.isArray(data) && data.length > 0) {
            setTracks(data);
            try { sessionStorage.setItem("poshplex_music_tracks", JSON.stringify(data)); } catch { }
          } else {
            setTracks([]);
            try { sessionStorage.removeItem("poshplex_music_tracks"); } catch { }
          }
        }
      } catch {
        clearTimeout(timeout);
        setTracks([]);
      }
    };

    if (typeof window !== "undefined") {
      if (document.readyState === "complete") {
        startTimer();
      } else {
        window.addEventListener("load", startTimer);
      }
    } else {
      fetchTracks();
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("load", startTimer);
      }
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedVolume = localStorage.getItem("poshplex_music_volume");
      if (savedVolume !== null) setVolume(parseFloat(savedVolume));
      const savedMinimized = localStorage.getItem("poshplex_music_minimized");
      if (savedMinimized !== null) setIsMinimized(savedMinimized === "true");
    }

    const handleToggle = () => setIsMinimized(prev => !prev);
    document.addEventListener("toggle-music", handleToggle);
    return () => document.removeEventListener("toggle-music", handleToggle);
  }, []);

  useEffect(() => {
    if (tracks.length > 0 && !hasRandomized) {
      setCurrentIndex(Math.floor(Math.random() * tracks.length));
      setHasRandomized(true);
    }
  }, [tracks, hasRandomized]);

  const currentTrack = tracks[currentIndex] || null;

  useEffect(() => {
    if (!currentTrack) return;

    const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    const audioUrlToPlay = currentTrack.audio_url.startsWith("http")
      ? currentTrack.audio_url
      : `${API}${currentTrack.audio_url}`;

    const isSameSrc = audioRef.current && (audioRef.current.src === audioUrlToPlay || audioRef.current.src.endsWith(currentTrack.audio_url));
    if (!audioRef.current) {
      audioRef.current = new Audio(audioUrlToPlay);
    } else if (!isSameSrc) {
      audioRef.current.src = audioUrlToPlay;
      audioRef.current.load();
    }

    const audio = audioRef.current;
    audio.volume = isMuted ? 0 : volume;
    audio.muted = isMuted;
    audio.loop = isLoopingRef.current;

    const handleTrackEnded = () => {
      // If looping, HTMLAudioElement with loop=true handles it automatically.
      // But just in case loop isn't supported or we want explicit control:
      if (!isLoopingRef.current && tracksRef.current.length > 0) {
        setCurrentIndex((prev) => (prev + 1) % tracksRef.current.length);
        setIsPlaying(true);
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const handleLoadedMetadata = () => {
      setDuration(audio.duration);
    };

    audio.addEventListener("ended", handleTrackEnded);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);

    if (isPlaying && audio.paused) {
      audio.play().catch((err) => {
        console.warn("Audio playback failed on track load:", err);
        setIsPlaying(false);
      });
    }

    return () => {
      audio.removeEventListener("ended", handleTrackEnded);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
    };
  }, [currentTrack]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      document.dispatchEvent(new CustomEvent("music-state", { detail: { isPlaying } }));
    }
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.play().catch(() => setIsPlaying(false));
    } else {
      audioRef.current.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = isMuted ? 0 : volume;
    if (typeof window !== "undefined") {
      localStorage.setItem("poshplex_music_volume", volume.toString());
    }
  }, [volume, isMuted]);

  const play = () => {
    setIsMuted(false);
    setIsPlaying(true);
    if (audioRef.current) {
      audioRef.current.play().catch(() => setIsPlaying(false));
    }
  };
  
  const pause = () => {
    setIsPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
    }
  };

  const pauseForVideo = useCallback(() => {
    // Pause background music if currently playing and remember to resume after video closes
    const audioPlaying = audioRef.current ? !audioRef.current.paused : false;
    if (isPlayingRef.current || audioPlaying) {
      pausedByVideoRef.current = true;
      isPlayingRef.current = false;
      setIsPlaying(false);
      if (audioRef.current) {
        audioRef.current.pause();
      }
    }
  }, []);

  const resumeAfterVideo = useCallback(() => {
    // Auto-resume music synchronously inside the close user gesture for mobile Safari/Chrome compatibility
    if (pausedByVideoRef.current) {
      pausedByVideoRef.current = false;
      isPlayingRef.current = true;
      setIsPlaying(true);
      if (audioRef.current) {
        audioRef.current.play().catch(() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
        });
      }
    }
  }, []);

  useEffect(() => {
    // Global DOM event hooks so any storefront video player can pause/resume music safely
    const onVideoPlay = () => pauseForVideo();
    const onVideoClose = () => resumeAfterVideo();
    document.addEventListener("poshplex-video-play", onVideoPlay);
    document.addEventListener("poshplex-video-close", onVideoClose);
    return () => {
      document.removeEventListener("poshplex-video-play", onVideoPlay);
      document.removeEventListener("poshplex-video-close", onVideoClose);
    };
  }, []);

  const toggleLoop = () => setIsLooping(prev => !prev);
  
  const seek = (time: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const playTrack = (index: number) => {
    if (index >= 0 && index < tracks.length) {
      setCurrentIndex(index);
      setIsPlaying(true);
      
      // On direct track selection, we must handle the src change immediately 
      // within the click event loop for iOS Safari compatibility.
      const track = tracks[index];
      if (track && audioRef.current) {
        const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
        const audioUrlToPlay = track.audio_url.startsWith("http")
          ? track.audio_url
          : `${API}${track.audio_url}`;
        
        const isSameSrc = audioRef.current.src === audioUrlToPlay || audioRef.current.src.endsWith(track.audio_url);
        if (!isSameSrc) {
          audioRef.current.src = audioUrlToPlay;
          audioRef.current.load();
        }
        audioRef.current.play().catch(() => setIsPlaying(false));
      }
    }
  };

  const skipNext = () => {
    if (tracks.length === 0) return;
    const nextIdx = (currentIndex + 1) % tracks.length;
    playTrack(nextIdx);
  };

  const skipPrev = () => {
    if (tracks.length === 0) return;
    const prevIdx = (currentIndex - 1 + tracks.length) % tracks.length;
    playTrack(prevIdx);
  };

  const changeVolume = (v: number) => {
    setVolume(v);
    if (v > 0) setIsMuted(false);
    if (audioRef.current) {
      audioRef.current.volume = v;
      if (v > 0) audioRef.current.muted = false;
    }
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
    if (audioRef.current) {
      audioRef.current.muted = !isMuted;
      if (isMuted && volume === 0) {
        changeVolume(0.5); // restore some volume if unmuting from 0
      }
    }
  };

  const toggleMinimize = () => {
    const nextMinimized = !isMinimized;
    setIsMinimized(nextMinimized);
    if (typeof window !== "undefined") {
      localStorage.setItem("poshplex_music_minimized", nextMinimized.toString());
    }
  };

  const isVisible = pathname !== "/checkout" && pathname !== "/payment";

  return (
    <MusicContext.Provider value={{
      tracks,
      currentTrack,
      currentIndex,
      isPlaying,
      isLooping,
      volume,
      isMuted,
      isMinimized,
      currentTime,
      duration,
      play,
      pause,
      pauseForVideo,
      resumeAfterVideo,
      skipNext,
      skipPrev,
      toggleLoop,
      seek,
      playTrack,
      changeVolume,
      toggleMute,
      toggleMinimize,
      isVisible,
      isMusicActive
    }}>
      {children}
    </MusicContext.Provider>
  );
};

export const useMusic = () => {
  const context = useContext(MusicContext);
  if (!context) throw new Error("useMusic must be used inside a MusicProvider");
  return context;
};
