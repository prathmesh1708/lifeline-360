import React from 'react';
import { Image } from 'react-native';
import { pictureSource } from '../api/pictures';

/** The admin's picture for an empty screen, or the drawn one (`children`) when there is none. */
export default function EmptyPicture({ value, children }: { value?: string; children: React.ReactNode }) {
  const source = pictureSource(value);
  return source ? <Image source={source} style={{ width: 200, height: 130 }} resizeMode="contain" /> : <>{children}</>;
}
