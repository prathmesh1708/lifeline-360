import React, { useState } from 'react';
import { Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import BannerCard from './BannerCard';
import { colors } from '../theme';
import { appConfig, useAppConfig } from '../api/appConfig';
import { pictureSource } from '../api/pictures';

/**
 * The sliding banners on the home screen, from Admin → App settings → Posters &
 * banners: those for this login and those for everyone. Nothing at all when
 * there are none. `gutter` is the side padding of the screen it sits in.
 */
export default function BannerCarousel({ login, gutter = 16, style }: { login: string; gutter?: number; style?: object }) {
  const { width: screen } = useWindowDimensions();
  const [slide, setSlide] = useState(0);
  useAppConfig();
  const banners = appConfig.banners.filter((b) => !b.logins?.length || b.logins.includes(login));
  if (!banners.length) return null;
  const width = screen - gutter * 2;
  const step = width + 10;
  const at = Math.min(slide, banners.length - 1);
  return (
    <View style={[{ marginHorizontal: -gutter }, style]}>
      <ScrollView
        horizontal
        snapToInterval={step}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, gap: 10, paddingBottom: 4 }}
        onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / step))}>
        {banners.map((b) => {
          const url = b.linkType === 'url' ? b.linkValue : undefined;
          return <BannerCard key={b.id} banner={b} source={pictureSource(b.imageUrl)} width={width} onPress={url ? () => Linking.openURL(url).catch(() => {}) : undefined} />;
        })}
      </ScrollView>
      {banners.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: 8 }}>
          {banners.map((b, k) => (
            <View key={b.id} style={{ width: k === at ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: k === at ? colors.teal : '#C9D6D3' }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
