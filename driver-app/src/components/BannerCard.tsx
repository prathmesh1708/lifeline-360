import React, { useState } from 'react';
import { Image, ImageSourcePropType, Pressable, View } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import T from './T';
import { Fade } from './brand';
import { colors, radius, shadow } from '../theme';
import type { AppBanner } from '../api/appConfig';
import { bannerTone } from '../utils/tone';

/**
 * One banner. Its height follows its text, so a long title never pushes the
 * button out of sight. The admin panel's live preview draws this same card.
 */
export default function BannerCard({ banner, source: picture, width, onPress }: { banner: AppBanner; source?: ImageSourcePropType; width: number; onPress?: () => void }) {
  const [failed, setFailed] = useState<string>();
  const source = failed !== undefined && failed === banner.imageUrl ? undefined : picture;
  const minHeight = Math.round(width / 2.15);
  const box = { width, minHeight, borderRadius: radius.xl, overflow: 'hidden' as const, ...shadow.card };
  const label = [banner.title, banner.accent, banner.subtitle].filter(Boolean).join(' ');
  const onError = () => setFailed(banner.imageUrl);

  if (banner.style === 'poster' && source) {
    return (
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={label} style={{ ...box, backgroundColor: banner.background || colors.tealSoft }}>
        <Image source={source} onError={onError} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} resizeMode="cover" />
      </Pressable>
    );
  }

  const tone = bannerTone(banner.background, { title: colors.tealDeep, accent: colors.teal, text: colors.ink2, tint: colors.tealSoft });
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} style={{ ...box, backgroundColor: tone.right }}>
      <Fade color={tone.left} to={tone.right} fromOpacity={1} toOpacity={1} />
      {source ? <Image source={source} onError={onError} style={{ position: 'absolute', right: 0, top: 0, width: '60%', height: '100%' }} resizeMode="cover" /> : null}
      {source ? <Fade color={tone.left} stops={[0.42, 0.8]} /> : null}
      <View style={{ flexGrow: 1, width: source ? Math.max(168, Math.min(200, width * 0.55)) : '100%', padding: 18, paddingRight: source ? 0 : 18, justifyContent: 'space-between', gap: 12 }}>
        <View style={{ gap: 6 }}>
          <T w="extrabold" size={22} color={tone.title} lh={26}>
            {banner.title}
            {banner.accent ? <T w="extrabold" size={22} color={tone.accent}>{` ${banner.accent}`}</T> : null}
          </T>
          {banner.subtitle ? (
            <T size={12} color={tone.text} lh={17}>
              {banner.subtitle}
            </T>
          ) : null}
        </View>
        {onPress && banner.ctaLabel ? (
          <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: tone.dark ? colors.white : colors.teal, ...shadow.card }}>
            <T w="bold" size={12} color={tone.dark ? colors.tealDeep : colors.white} style={{ flexShrink: 1 }}>
              {banner.ctaLabel}
            </T>
            <ArrowRight size={13} color={tone.dark ? colors.tealDeep : colors.white} strokeWidth={2.6} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
