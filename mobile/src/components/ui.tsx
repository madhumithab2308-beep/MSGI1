import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Eye, EyeOff, Search, AlertTriangle, Inbox } from 'lucide-react-native';
import { sanitizeAvatarUrl } from '@shared/utils/urlSanitizer';
import { COLORS } from '../constants/theme';

export const ScreenContainer: React.FC<{
  children: React.ReactNode;
  scroll?: boolean;
  keyboardAware?: boolean;
}> = ({ children, scroll = false, keyboardAware = false }) => {
  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.flex}>{children}</View>
  );

  const wrapped = keyboardAware ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {inner}
    </KeyboardAvoidingView>
  ) : (
    inner
  );

  return <SafeAreaView style={styles.safeArea}>{wrapped}</SafeAreaView>;
};

export const AppHeader: React.FC<{
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
}> = ({ title, subtitle, rightElement }) => (
  <View style={styles.header}>
    <View style={styles.headerLeft}>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={styles.headerSubtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
    {rightElement}
  </View>
);

export const PrimaryButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'navy' | 'danger' | 'emerald';
}> = ({ label, onPress, disabled = false, loading = false, variant = 'navy' }) => {
  const bgColor =
    variant === 'danger'
      ? COLORS.danger
      : variant === 'emerald'
        ? COLORS.success
        : COLORS.navy;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.primaryBtn,
        { backgroundColor: bgColor },
        (disabled || loading) && styles.btnDisabled,
        pressed && styles.btnPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={COLORS.white} size="small" />
      ) : (
        <Text style={styles.primaryBtnText}>{label}</Text>
      )}
    </Pressable>
  );
};

export const SecondaryButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
}> = ({ label, onPress, disabled = false }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={({ pressed }) => [
      styles.secondaryBtn,
      disabled && styles.btnDisabled,
      pressed && styles.btnPressed,
    ]}
  >
    <Text style={styles.secondaryBtnText}>{label}</Text>
  </Pressable>
);

export const AppTextInput: React.FC<
  TextInputProps & {
    label?: string;
    errorText?: string;
  }
> = ({ label, errorText, style, ...props }) => (
  <View style={styles.inputGroup}>
    {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
    <TextInput
      placeholderTextColor={COLORS.textMuted}
      style={[styles.input, errorText ? styles.inputErrorBorder : null, style]}
      {...props}
    />
    {errorText ? <Text style={styles.errorHelper}>{errorText}</Text> : null}
  </View>
);

export const PasswordInput: React.FC<
  Omit<TextInputProps, 'secureTextEntry'> & {
    label?: string;
  }
> = ({ label, style, ...props }) => {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.inputGroup}>
      {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
      <View style={styles.passwordWrap}>
        <TextInput
          placeholderTextColor={COLORS.textMuted}
          secureTextEntry={!visible}
          autoCapitalize="none"
          style={[styles.passwordInput, style]}
          {...props}
        />
        <Pressable
          onPress={() => setVisible((v) => !v)}
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          style={styles.eyeBtn}
        >
          {visible ? (
            <EyeOff size={18} color={COLORS.textMuted} />
          ) : (
            <Eye size={18} color={COLORS.textMuted} />
          )}
        </Pressable>
      </View>
    </View>
  );
};

export const SearchBar: React.FC<{
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
}> = ({ value, onChangeText, placeholder = 'Search...' }) => (
  <View style={styles.searchBar}>
    <Search size={16} color={COLORS.textMuted} />
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={COLORS.textMuted}
      style={styles.searchInput}
      returnKeyType="search"
    />
  </View>
);

export const FilterChips: React.FC<{
  options: Array<{ id: string; label: string }>;
  selectedId: string;
  onSelect: (id: string) => void;
}> = ({ options, selectedId, onSelect }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={styles.chipsRow}
  >
    {options.map((opt) => {
      const active = opt.id === selectedId;
      return (
        <Pressable
          key={opt.id}
          onPress={() => onSelect(opt.id)}
          style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
        >
          <Text style={[styles.chipText, active ? styles.chipTextActive : styles.chipTextInactive]}>
            {opt.label}
          </Text>
        </Pressable>
      );
    })}
  </ScrollView>
);

export const ProfileAvatar: React.FC<{
  uri?: string | null;
  name?: string;
  size?: number;
}> = ({ uri, name, size = 44 }) => (
  <Image
    source={{ uri: sanitizeAvatarUrl(uri, name) }}
    style={{
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    }}
  />
);

export const BadgePill: React.FC<{
  label: string;
  tone?: 'navy' | 'gold' | 'success' | 'warning' | 'danger' | 'neutral';
}> = ({ label, tone = 'neutral' }) => {
  const palette =
    tone === 'navy'
      ? { bg: '#EFF6FF', fg: COLORS.royal, border: '#BFDBFE' }
      : tone === 'gold'
        ? { bg: '#FEF9C3', fg: '#854D0E', border: '#FDE047' }
        : tone === 'success'
          ? { bg: COLORS.successBg, fg: COLORS.success, border: '#A7F3D0' }
          : tone === 'warning'
            ? { bg: COLORS.warningBg, fg: COLORS.warning, border: '#FDE68A' }
            : tone === 'danger'
              ? { bg: COLORS.dangerBg, fg: COLORS.danger, border: '#FECDD3' }
              : { bg: COLORS.surface, fg: COLORS.textMuted, border: COLORS.border };

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.badgeText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
};

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <View style={styles.stateBox}>
    <ActivityIndicator size="large" color={COLORS.navy} />
    <Text style={styles.stateTitle}>{label}</Text>
  </View>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Something went wrong', message, onRetry }) => (
  <View style={styles.stateBox}>
    <View style={[styles.stateIcon, { backgroundColor: COLORS.dangerBg }]}>
      <AlertTriangle size={24} color={COLORS.danger} />
    </View>
    <Text style={styles.stateTitle}>{title}</Text>
    <Text style={styles.stateDesc}>{message}</Text>
    {onRetry ? (
      <View style={styles.stateAction}>
        <PrimaryButton label="Retry" onPress={onRetry} />
      </View>
    ) : null}
  </View>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <View style={styles.stateBox}>
    <View style={[styles.stateIcon, { backgroundColor: '#EFF6FF' }]}>
      <Inbox size={24} color={COLORS.royal} />
    </View>
    <Text style={styles.stateTitle}>{title}</Text>
    <Text style={styles.stateDesc}>{description}</Text>
    {actionLabel && onAction ? (
      <View style={styles.stateAction}>
        <PrimaryButton label={actionLabel} onPress={onAction} />
      </View>
    ) : null}
  </View>
);

export function confirmAction(title: string, message: string, onConfirm: () => void) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Confirm', style: 'destructive', onPress: onConfirm },
  ]);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { padding: 16, paddingBottom: 32, gap: 14 },
  header: {
    backgroundColor: COLORS.navy,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerLeft: { flex: 1 },
  headerTitle: { color: COLORS.white, fontSize: 18, fontWeight: '800' },
  headerSubtitle: { color: '#BFDBFE', fontSize: 12, marginTop: 2 },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontWeight: '700', fontSize: 14 },
  secondaryBtn: {
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  secondaryBtnText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  btnDisabled: { opacity: 0.5 },
  btnPressed: { opacity: 0.85 },
  inputGroup: { gap: 6 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
  },
  inputErrorBorder: { borderColor: COLORS.danger },
  errorHelper: { color: COLORS.danger, fontSize: 12, fontWeight: '600' },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
  },
  eyeBtn: { padding: 6 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.text, paddingVertical: 2 },
  chipsRow: { gap: 8, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  chipInactive: { backgroundColor: COLORS.white, borderColor: COLORS.border },
  chipText: { fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: COLORS.white },
  chipTextInactive: { color: COLORS.textMuted },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  stateBox: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginVertical: 8,
  },
  stateIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stateTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  stateDesc: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 19 },
  stateAction: { marginTop: 8, minWidth: 140 },
});
