import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TouchableOpacity,
  Keyboard,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/Button';
import { InputField } from '../../components/InputField';
import { Label, BodySm, Mono, FONT } from '../../components/Typography';
import { LogoIcon, EyeOffIcon, EyeOnIcon, ForwardIcon, CityGridWatermark } from '../../components/Icons';
import { getDeviceId } from '../../services/offlineQueue';

export function LoginScreen() {
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [deviceId, setDeviceId] = useState('-');

  useEffect(() => {
    getDeviceId().then(setDeviceId);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const keyboardOpen = keyboardHeight > 0;

  // Keyboard membuka: simpan tingginya untuk padding bawah + ubah alignment
  // konten dari tengah ke atas supaya halaman bisa di-scroll.
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) =>
      setKeyboardHeight(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Input yang difokuskan tetap terlihat di atas keyboard.
  const scrollToInput = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
  };

  const onSubmit = async () => {
    setError(null);
    if (!username.trim() || !password) {
      setError('Email dan kata sandi wajib diisi.');
      return;
    }
    setIsLoading(true);
    try {
      await login(username.trim().toLowerCase(), password);
    } catch (err: any) {
      setError(err?.message || 'Login gagal. Silakan coba lagi.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Android memakai windowSoftInputMode="adjustResize" (manifest), jadi
          cabang Android KAV tidak perlu kompensasi tambahan. iOS butuh
          'padding'. Satu-satunya scroll owner adalah ScrollView di bawah. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scrollContent,
            keyboardOpen
              ? {
                  justifyContent: 'flex-start',
                  paddingBottom: 48 + keyboardHeight,
                }
              : null,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {/* Top: City Grid Watermark + Brand */}
          <View style={styles.watermarkContainer}>
            <View style={styles.watermarkAbsolute} pointerEvents="none">
              <CityGridWatermark width={390} height={256} />
            </View>

            <View style={styles.brandSection}>
              <View style={styles.logoContainer}>
                <LogoIcon size={56} color="#FFFFFF" />
              </View>
              <Text style={styles.brandTitle}>SFA Return</Text>
              <Text style={styles.brandSubtitle}>Mobile Sales Force Automation</Text>
            </View>
          </View>

          {/* Center: Login Form Card */}
          <View style={[styles.formContainer, keyboardOpen && styles.formContainerTop]}>
            <View style={styles.formCard}>
              <InputField
                label="Email"
                value={username}
                onChangeText={setUsername}
                placeholder="budi@sfa.com"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
                onFocus={scrollToInput}
              />

              <View style={styles.passwordGap} />

              <InputField
                ref={passwordRef}
                label="Kata Sandi"
                value={password}
                onChangeText={setPassword}
                placeholder="Masukkan kata sandi"
                secureTextEntry={!showPassword}
                autoComplete="current-password"
                returnKeyType="done"
                onSubmitEditing={() => void onSubmit()}
                onFocus={scrollToInput}
                icon={
                  showPassword ? (
                    <EyeOnIcon size={20} color="#475569" />
                  ) : (
                    <EyeOffIcon size={20} color="#475569" />
                  )
                }
                iconPosition="right"
                onIconPress={() => setShowPassword((v) => !v)}
              />

              <View style={styles.buttonContainer}>
                <BodySm style={styles.loginHint}>Siap masuk dengan akun sales terdaftar</BodySm>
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
          </View>

          {/* Bottom: Status Pill */}
          <View style={styles.statusContainer}>
            <View style={styles.statusPill}>
              <View style={styles.statusDot} />
              <Mono>Offline JWT Token Ready • SQLite</Mono>
            </View>
            {/* Shown so the sales user can tell the super admin which device
                to assign to this account. */}
            <View style={styles.devicePill}>
              <View style={styles.deviceDot} />
              <Mono style={styles.deviceText}>Device ID: {deviceId} • Perangkat Terikat</Mono>
            </View>
          </View>

          {error ? (
            <View style={styles.errorContainer}>
              <BodySm style={styles.errorText}>{error}</BodySm>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    flexGrow: 1,
    // breathing room so the status pill clears the keyboard when scrolled
    paddingBottom: 48,
  },
  watermarkContainer: {
    position: 'relative',
    width: '100%',
    paddingTop: 32,
    paddingBottom: 24,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  watermarkAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 160,
    overflow: 'hidden',
  },
  brandSection: {
    position: 'relative',
    zIndex: 10,
    marginTop: 40,
    alignItems: 'center',
    gap: 12,
  },
  logoContainer: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 8,
  },
  brandTitle: {
    fontFamily: FONT.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.24,
    color: '#111827',
    textAlign: 'center',
  },
  brandSubtitle: {
    fontFamily: FONT.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
    textAlign: 'center',
  },
  loginHint: {
    color: '#475569',
    textAlign: 'center',
  },
  formContainer: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    flex: 1,
    justifyContent: 'center',
  },
  formContainerTop: {
    justifyContent: 'flex-start',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 24,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 4,
    gap: 16,
  },
  passwordGap: {
    height: 16,
  },
  buttonContainer: {
    marginTop: 8,
  },
  statusContainer: {
    paddingHorizontal: 24,
    paddingBottom: 32,
    paddingTop: 16,
    alignItems: 'center',
  },
  devicePill: {
    marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 5,
    alignSelf: 'center', borderRadius: 9999, borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.3)', backgroundColor: '#F6FFF1',
    paddingHorizontal: 10, paddingVertical: 3,
  },
  deviceDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16A34A' },
  deviceText: {
    color: '#006E2D',
    textAlign: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 9999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16A34A',
  },
  errorContainer: {
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  errorText: {
    color: '#DC2626',
    textAlign: 'center',
  },
});

export default LoginScreen;
