import { useState } from "react";
import { SceneArtSvg } from "./sceneArt";
import type { MemoirEntryArtProps } from "./MemoirEntryArt";

export const photos: string[] = [];

export function MemoirEntryArt({imageUrl, sceneType, alt}: MemoirEntryArtProps) {
  const [failed, setFailed] = useState<string>();
  const src = imageUrl && photos[Number(imageUrl)];
  return src && src !== failed && src.startsWith("data:image/png;base64,")
    ? <img className="lm-entry-photo" src={src} alt={alt} onError={() => setFailed(src)} />
    : <SceneArtSvg sceneType={sceneType} />;
}
