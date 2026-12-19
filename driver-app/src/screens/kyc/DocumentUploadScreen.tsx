import React, { useState } from 'react';
import { View, ScrollView, Alert, Image, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Camera, RefreshCw } from 'lucide-react-native';
import { AppBar, Button, Card, Field } from '../../components/ui';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { dmyToIso, isoToDmy, partnerApi, pickDocumentPhoto, type PickedFile } from '../../api/partner';
import { ApiError } from '../../api/client';

export default function DocumentUploadScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { docId, title } = route.params || {};
  const { kyc, applyKyc } = useDriverStore();
  const item = kyc?.documents.find((d) => d.type === docId);
  const photoOptional = Boolean(item?.photoOptional);

  const [file, setFile] = useState<PickedFile | null>(null);
  const [docNumber, setDocNumber] = useState(item?.document?.number || '');
  const [expiry, setExpiry] = useState(isoToDmy(item?.document?.expiryDate));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const onExpiry = (t: string) => {
    const d = t.replace(/\D/g, '').slice(0, 8);
    setExpiry([d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/'));
  };

  const choose = async () => {
    const picked = await pickDocumentPhoto({ selfie: docId === 'photo' });
    if (picked) {
      setFile(picked);
      setErrors((e) => ({ ...e, file: '' }));
    }
  };

  const handleSave = async () => {
    if (!file && !photoOptional) {
      setErrors({ file: docId === 'photo' ? 'Add your photo' : 'Add a photo of the document' });
      return;
    }
    if (item?.needsExpiry && !dmyToIso(expiry)) {
      setErrors({ expiryDate: 'Enter the expiry date as DD/MM/YYYY' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      applyKyc(await partnerApi.uploadDocument(docId, file, { number: docNumber.trim(), expiryDate: dmyToIso(expiry) }));
      Alert.alert('Document uploaded', 'Sent for verification. Our team usually checks documents within 24 hours.', [{ text: 'OK', onPress: () => nav.goBack() }]);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fieldErrors || { _form: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title={item?.title || title || 'Document'} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }} keyboardShouldPersistTaps="handled">
        <T w="extrabold" size={20} style={{ marginBottom: 4 }}>
          {photoOptional ? 'Upload Document' : docId === 'photo' ? 'Upload Your Photo' : 'Upload Document Photo'}
        </T>
        <T size={13} color={colors.muted} style={{ marginBottom: photoOptional ? 6 : 16 }}>
          {item?.description || 'Make sure the text is clearly visible and the whole document is in the frame.'}
        </T>
        {photoOptional ? (
          <T size={13} color={colors.muted} style={{ marginBottom: 16 }}>
            The photo is optional. You can send just the details below.
          </T>
        ) : null}
        {item?.document?.rejectionReason && item.state === 'rejected' ? (
          <T size={13} color={colors.redText} style={{ marginBottom: 12 }}>
            Rejected: {item.document.rejectionReason}
          </T>
        ) : null}

        <Pressable onPress={choose} accessibilityRole="button" accessibilityLabel={file ? 'Change photo' : 'Add photo'}>
          <Card
            style={{
              height: 200,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surface2,
              borderStyle: 'dashed',
              borderColor: errors.file ? colors.red : colors.teal,
              marginBottom: 6,
              overflow: 'hidden',
              padding: 0,
            }}>
            {file ? (
              <>
                <Image source={{ uri: file.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                <View style={{ position: 'absolute', bottom: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.white, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <RefreshCw size={14} color={colors.teal} />
                  <T w="bold" size={12} color={colors.teal}>
                    Change
                  </T>
                </View>
              </>
            ) : (
              <>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                  <Camera size={28} color={colors.teal} />
                </View>
                <T w="bold" size={14} color={colors.ink}>
                  {item?.document ? 'Take a new photo' : 'Tap to add a photo'}
                  {photoOptional ? ' (optional)' : ''}
                </T>
                <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  Camera or gallery · up to 5 MB
                </T>
              </>
            )}
          </Card>
        </Pressable>
        {errors.file ? (
          <T size={12} color={colors.redText} style={{ marginBottom: 10 }}>
            {errors.file}
          </T>
        ) : (
          <View style={{ height: 14 }} />
        )}

        {item?.numberLabel ? <Field label={item.numberLabel} value={docNumber} onChangeText={setDocNumber} autoCapitalize="characters" error={errors.number} /> : null}
        {item?.needsExpiry ? <Field label="Expiry Date (DD/MM/YYYY)" value={expiry} onChangeText={onExpiry} keyboardType="number-pad" placeholder="14/10/2029" error={errors.expiryDate} /> : null}

        {errors._form ? (
          <T size={13} color={colors.redText} style={{ marginTop: 6 }}>
            {errors._form}
          </T>
        ) : null}
        <View style={{ height: 16 }} />
        <Button title={file || !photoOptional ? 'Upload for Verification' : 'Save without photo'} loading={busy} disabled={!item} onPress={handleSave} />
      </ScrollView>
    </View>
  );
}
