import React, { useState } from 'react';
import { Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import BannerCard from './BannerCard';
import { colors } from '../theme';
import { appConfig, serviceOn, useCatalogVersion, type AppBanner } from '../api/catalog';
import { pictureSource } from '../api/pictures';

/**
 * Banners from Admin → App settings → Posters & banners.
 */

/** Shown until the server has answered once (and while it has never had banners). */
const BUILT_IN: AppBanner[] = [
  { id: 'member', style: 'photo', imageUrl: 'builtin:user/banner-family.jpg', background: '#FFEFC2', title: 'One membership,', accent: 'whole family', subtitle: 'Consultation and lab benefits together.', ctaLabel: 'View plans', linkType: 'service', linkValue: 'membership' },
  { id: 'lab', style: 'photo', imageUrl: 'builtin:user/banner-lab.jpg', background: '#D9E6FB', title: 'Lab tests', accent: 'at home', subtitle: 'Sample pickup from home, digital reports in the app.', ctaLabel: 'Book a test', linkType: 'service', linkValue: 'lab' },
];

/** Where each "Open a service" choice leads in the app. */
const SERVICE_SCREENS: Record<string, [string, object?]> = {
  doctor: ['FindDoctor', {}],
  medicine: ['MedicineStore'],
  lab: ['LabHome'],
  nursing: ['NursingHome'],
  ambulance: ['AmbulanceBook'],
  blood: ['BloodRequest'],
  membership: ['MembershipPlans'],
  ayushman: ['HospitalHome'],
};

function actionOf(b: AppBanner, navigation: any): (() => void) | undefined {
  const value = b.linkValue;
  if (!value) return undefined;
  if (b.linkType === 'url') return () => Linking.openURL(value).catch(() => {});
  if (b.linkType === 'screen') return () => navigation.navigate(value);
  if (b.linkType === 'service' && SERVICE_SCREENS[value]) {
    const [screen, params] = SERVICE_SCREENS[value];
    return () => navigation.navigate(screen, params);
  }
  return undefined;
}

export function bannersFor(placement: string): AppBanner[] {
  const all = appConfig.builtInBanners ? BUILT_IN : appConfig.banners;
  return all.filter((b) => (b.placement || 'home') === placement && !(b.linkType === 'service' && b.linkValue && !serviceOn(b.linkValue)));
}

/** The sliding banners for one place in the app; nothing at all when the admin has none there. */
export default function BannerCarousel({ placement = 'home', navigation, style }: { placement?: string; navigation: any; style?: object }) {
  const { width: screen } = useWindowDimensions();
  const [slide, setSlide] = useState(0);
  useCatalogVersion(); // redraw when the admin changes them
  const banners = bannersFor(placement);
  if (!banners.length) return null;
  const width = screen - 36;
  const step = width + 10;
  const at = Math.min(slide, banners.length - 1);
  return (
    <View style={style}>
      <ScrollView
        horizontal
        snapToInterval={step}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 18, gap: 10, paddingBottom: 4 }}
        onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / step))}>
        {banners.map((b) => (
          <BannerCard key={b.id} banner={b} source={pictureSource(b.imageUrl)} width={width} onPress={actionOf(b, navigation)} />
        ))}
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
