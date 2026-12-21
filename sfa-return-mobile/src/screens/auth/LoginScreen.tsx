// SFA Return - Login, rebuilt from the Stitch reference
// (screens/login/LoginScreen.html). Auth logic stays in AuthContext.
import React, { useRef, useState } from 'react';
import {
  View, Text, ScrollView, KeyboardAvoidingView, Platform, StyleSheet,
  TouchableOpacity, Keyboard, type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/Button';
import { InputField } from '../../components/InputField';
import { BodySm, Mono, FONT } from '../../components/Typography';
import { LogoIcon, EyeOffIcon, EyeOnIcon, ForwardIcon, CityGridWatermark } from '../../components/Icons';
import { getDeviceId } from '../../services/offlineQueue';

export function LoginScreen() {
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [deviceId, setDeviceId] = useState('-');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  React.useEffect(() => {
    getDeviceId().then(setDeviceId);
  }, []);

  const onSubmit = async () => {
    Keyboard.dismiss();
    if (!username.trim() || !password) {
      setError('Email dan kata sandi wajib diisi.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      await login(username.trim(), password);
    } catch (e: any) {
      setError(e?.message ?? 'Login gagal. Periksa email dan kata sandi.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header: city-grid watermark, emblem, title */}
          <View style={styles.header}>
            <View style={styles.watermark} pointerEvents="none">
              <CityGridWatermark width={390} height={256} />
            </View>
            <View style={styles.emblem}>
              <LogoIcon size={36} color="#FFFFFF" />
            </View>
            <View style={styles.brandText}>
              <Text style={styles.brandTitle}>SFA Return</Text>
              <Text style={styles.brandSubtitle}>Mobile Sales Force Automation</Text>
            </View>
          </View>

          {/* Form card */}
          <View style={styles.formWrap}>
            <View style={styles.card}>
              <InputField
                label="Email"
                placeholder="budi@sfa.com"
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />

              <InputField
                ref={passwordRef}
                label="Kata Sandi"
                placeholder="Masukkan kata sandi"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={onSubmit}
                icon={showPassword ? <EyeOnIcon size={20} color="#475569" /> : <EyeOffIcon size={20} color="#475569" />}
                onIconPress={() => setShowPassword((v) => !v)}
              />

              <BodySm style={styles.hint}>Siap masuk dengan akun sales terdaftar</BodySm>

              <Button
                variant="with-icon"
                size="lg"
                fullWidth
                loading={isLoading}
                onPress={onSubmit}
                icon={<ForwardIcon size={20} color="#111827" />}
                iconPosition="right"
              >
                Masuk
              </Button>
            </View>
          </View>

          {/* Status and device */}
          <View style={styles.footer}>
            <View style={styles.statusPill}>
              <View style={styles.statusDot} />
              <Mono>Offline JWT Token Ready • SQLite</Mono>
            </View>
            <View style={styles.devicePill}>
              <View style={styles.deviceDot} />
              <Mono style={styles.deviceText}>Device ID: {deviceId} • Perangkat Terikat</Mono>
            </View>
            {error ? (
              <View style={styles.errorWrap}>
                <BodySm style={styles.errorText}>{error}</BodySm>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'space-between', paddingBottom: 24 },

  header: {
    alignItems: 'center', paddingTop: 32, paddingBottom: 24,
    paddingHorizontal: 24, gap: 12, overflow: 'hidden',
  },
  watermark: { position: 'absolute', top: 0, left: 0, right: 0, height: 256 },
  emblem: {
    width: 64, height: 64, borderRadius: 16, backgroundColor: '#111827',
    alignItems: 'center', justifyContent: 'center', zIndex: 1,
  },
  brandText: { alignItems: 'center', gap: 4, zIndex: 1 },
  brandTitle: {
    fontFamily: FONT.bold, fontSize: 24, lineHeight: 30,
    letterSpacing: -0.24, color: '#111827', textAlign: 'center',
  },
  brandSubtitle: {
    fontFamily: FONT.medium, fontSize: 13, lineHeight: 18,
    color: '#475569', textAlign: 'center',
  },

  formWrap: { paddingHorizontal: 24 },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 24, borderWidth: 1,
    borderColor: '#E2E8F0', padding: 24, gap: 16,
  },
  hint: { color: '#475569', textAlign: 'center' },

  footer: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 24, gap: 6 },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 9999, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2E8F0',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  devicePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 9999, borderWidth: 1, borderColor: 'rgba(22,163,74,0.3)',
    backgroundColor: '#F6FFF1', paddingHorizontal: 10, paddingVertical: 3,
  },
  deviceDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16A34A' },
  deviceText: { color: '#006E2D' },
  errorWrap: {
    width: '100%', borderRadius: 12, borderWidth: 1,
    borderColor: 'rgba(220,38,38,0.3)', backgroundColor: '#FEF2F2',
    paddingHorizontal: 12, paddingVertical: 8, marginTop: 4,
  },
  errorText: { color: '#991B1B', textAlign: 'center' },
});

export default LoginScreen;
