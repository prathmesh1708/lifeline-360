import React from 'react';
import { View } from 'react-native';
import T from './T';
import { colors } from '../theme';
import type { LegalPage } from '../api/help';

/** The body of a terms or privacy page. */
export default function LegalText({ page }: { page: LegalPage }) {
  return (
    <View style={{ gap: 16 }}>
      {page.intro ? <T size={14} color={colors.ink2} lh={22}>{page.intro}</T> : null}
      {page.sections.map((s) => (
        <View key={s.id} style={{ gap: 6 }}>
          <T w="bold" size={15}>{s.title}</T>
          {s.paragraphs.map((p, i) => <T key={i} size={14} color={colors.ink2} lh={22}>{p}</T>)}
          {s.list.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <T size={14} color={colors.teal} lh={22}>•</T>
              <T size={14} color={colors.ink2} lh={22} style={{ flex: 1 }}>{p}</T>
            </View>
          ))}
        </View>
      ))}
      {page.lastUpdated ? <T size={12} color={colors.muted}>Last updated {page.lastUpdated}</T> : null}
    </View>
  );
}
