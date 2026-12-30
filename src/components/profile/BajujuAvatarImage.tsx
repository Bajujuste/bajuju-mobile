import React, { useEffect, useState } from 'react';
import { Image, ImageProps, ImageSourcePropType } from 'react-native';
import { eventThumbUrl } from '../../lib/eventCards';

type Props = Omit<ImageProps, 'source'> & {
  uri: string | null | undefined;
  // Immagine da mostrare se la persona non ha foto (es. il panda).
  fallback?: ImageSourcePropType;
  // Larghezza in pixel della copia ridotta. 200 basta per i cerchietti; più grande per la foto del profilo.
  thumbWidth?: number;
};

// Foto profilo leggera: scarica una copia ridotta della stessa foto (Supabase la ridimensiona al volo)
// invece dell'originale da 1-2 MB. Se la copia ridotta non arriva, mostra l'originale.
// La foto originale resta per lo schermo intero (BajujuPhotoViewer).
export function BajujuAvatarImage({ uri, fallback, thumbWidth = 200, ...props }: Props) {
  const [source, setSource] = useState(() => eventThumbUrl(uri, thumbWidth));
  useEffect(() => { setSource(eventThumbUrl(uri, thumbWidth)); }, [uri, thumbWidth]);

  if (!source) return fallback ? <Image {...props} source={fallback} /> : null;

  return (
    <Image
      {...props}
      source={{ uri: source }}
      onError={(event) => {
        const original = String(uri || '').trim();
        if (original && source !== original) setSource(original);
        else props.onError?.(event);
      }}
    />
  );
}
