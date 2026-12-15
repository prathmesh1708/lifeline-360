import React from 'react';
import { View } from 'react-native';
import T from './T';
import { colors } from '../theme';
import { useDriverStore } from '../store/DriverStore';

/** Top of each registration step: what happens next, and that progress is kept. `resumed` = a returning driver. */
export default function RegistrationNote({ step, resumed }: { step: number; resumed?: boolean }) {
  const { isRider } = useDriverStore();
  return (
    <View style={{ backgroundColor: colors.tealTint, borderColor: colors.tealLine, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 18 }}>
      <T w="bold" size={13} color={colors.tealDeep}>
        {resumed ? 'Welcome back. Your registration is saved.' : 'Your account is created.'}
      </T>
      <T size={12} color={colors.tealDeep} lh={17} style={{ marginTop: 3 }}>
        {resumed ? `Pick up at step ${step} of 3. ` : 'Finish these 3 steps and submit. '}
        {isRider ? 'Each step is saved when you tap Next, and you can take deliveries once we verify your details.' : 'Each step is saved when you tap Next, and you can take trips once we verify your details.'}
      </T>
    </View>
  );
}
