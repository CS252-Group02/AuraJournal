import { useEffect, useRef, useState } from "react";
import { createMemoryImageLoader } from "../pixelMemories/pixelMemoriesApi.js";
import { SceneArtSvg } from "./sceneArt";

export interface MemoirEntryArtProps {
  imageUrl?: string | null;
  sceneType: string;
  alt: string;
  className?: string;
}

export function MemoirEntryArt({imageUrl, sceneType, alt, className}: MemoirEntryArtProps) {
  const loaderRef = useRef<ReturnType<typeof createMemoryImageLoader> | null>(null);
  const [photo, setPhoto] = useState<{path: string; url: string} | null>(null);
  useEffect(() => {
    setPhoto(null);
    if (!imageUrl) return;
    const loader = createMemoryImageLoader({
      onChange(state: {status: string; url?: string}) {
        setPhoto(state.status === "ready" && state.url ? {path: imageUrl, url: state.url} : null);
      }
    });
    loaderRef.current = loader;
    void loader.load(imageUrl);
    return () => {
      loader.cancel();
      loaderRef.current = null;
    };
  }, [imageUrl]);

  return photo && photo.path === imageUrl
    ? <img src={photo.url} alt={alt} className={`lm-entry-photo ${className ?? ""}`}
        onError={() => loaderRef.current?.unavailable(photo.url)} />
    : <SceneArtSvg sceneType={sceneType} />;
}
