import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { LogOut, RefreshCw, Camera } from 'lucide-react-native';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { getMobileStorage } from '../lib/firebase';
import { mobileUserRepository } from '../repositories/userRepository';
import {
  AppHeader,
  AppTextInput,
  BadgePill,
  PrimaryButton,
  ProfileAvatar,
  ScreenContainer,
  SecondaryButton,
  confirmAction,
} from '../components/ui';

export const ProfileScreen: React.FC = () => {
  const { identity, refreshSession, logout } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [skillsRaw, setSkillsRaw] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [currentRole, setCurrentRole] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [isMentor, setIsMentor] = useState(false);
  const [contactPermitted, setContactPermitted] = useState(false);
  const [currentEducation, setCurrentEducation] = useState('');
  const [seekingMentorship, setSeekingMentorship] = useState(false);
  const [seekingInternship, setSeekingInternship] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    if (!identity) return;
    setDisplayName(identity.displayName);
    setHeadline(identity.headline);
    setBio(identity.bio);
    setSkillsRaw(identity.skills.join(', '));
    setAvatarUrl(identity.avatar);
    setCurrentRole(identity.role);
    setCompany(identity.company);
    setLocation(identity.location);
    setIsMentor(identity.isMentor);
    setContactPermitted(identity.contactPermitted);
    setCurrentEducation(identity.currentEducation || '');
    setSeekingMentorship(Boolean(identity.seekingMentorship));
    setSeekingInternship(Boolean(identity.seekingInternship));
  }, [identity]);

  if (!identity) return null;

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow photo library access to update your avatar.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
    });
    if (picked.canceled || !picked.assets[0]) return;

    setUploadingAvatar(true);
    try {
      const asset = picked.assets[0];
      const res = await fetch(asset.uri);
      const blob = await res.blob();
      if (blob.size > 5 * 1024 * 1024) {
        throw new Error('Avatar image must be 5 MB or smaller.');
      }
      const hex = Array.from({ length: 12 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      const objectPath = `avatars/${identity.uid}/avatar-${Date.now()}-${hex}.jpg`;
      const storageRef = ref(getMobileStorage(), objectPath);
      await new Promise<void>((resolve, reject) => {
        const task = uploadBytesResumable(storageRef, blob, { contentType: 'image/jpeg' });
        task.on('state_changed', undefined, reject, () => resolve());
      });
      const url = await getDownloadURL(storageRef);
      setAvatarUrl(url);
      Alert.alert('Photo Uploaded', 'Tap Save Profile to apply your new photo.');
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const skills = skillsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const safeAvatar = avatarUrl.startsWith('https://') ? avatarUrl : '';

      if (identity.userRole === 'student') {
        await mobileUserRepository.updateStudentProfile(identity.uid, {
          displayName: displayName.trim(),
          avatarUrl: safeAvatar,
          headline: headline.trim(),
          bio: bio.trim(),
          currentEducation: currentEducation.trim(),
          skills,
          careerInterests: identity.careerInterests ?? [],
          seekingMentorship,
          seekingInternship,
          networkingOpen: identity.networkingOpen !== false,
          linkedinUrl: identity.linkedinUrl || '',
          githubUrl: identity.githubUrl || '',
        });
      } else if (identity.userRole === 'alumni') {
        await mobileUserRepository.updateAlumniProfile(identity.uid, {
          displayName: displayName.trim(),
          avatarUrl: safeAvatar,
          headline: headline.trim(),
          bio: bio.trim(),
          currentRole: currentRole.trim(),
          company: company.trim(),
          industry: identity.industry || '',
          location: location.trim(),
          country: identity.country || 'India',
          experienceSummary: identity.experienceSummary || '',
          skills,
          isMentor,
          mentorTopics: identity.mentorTopics ?? [],
          openToInternships: Boolean(identity.openToInternships),
          contactPermitted,
          linkedinUrl: identity.linkedinUrl || '',
        });
      }
      await refreshSession(false);
      Alert.alert('Profile Updated', 'Your changes have been saved to Firestore.');
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer keyboardAware>
      <AppHeader
        title="My Profile"
        subtitle={`${identity.branchCode} • ${identity.deptShort} • Verified`}
        rightElement={
          <Pressable
            onPress={() =>
              confirmAction('Sign Out', 'Sign out of MSGI One on this device?', () => void logout())
            }
            style={styles.logoutBtn}
          >
            <LogOut size={16} color={COLORS.gold} />
            <Text style={styles.logoutText}>Sign Out</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.avatarRow}>
            <ProfileAvatar uri={avatarUrl || identity.avatar} name={identity.displayName} size={68} />
            <View style={styles.avatarMeta}>
              <Text style={styles.name}>{identity.displayName}</Text>
              <Text style={styles.email}>{identity.email}</Text>
              <BadgePill label={`${identity.userRole.toUpperCase()} • ${identity.branchCode}`} tone="navy" />
            </View>
          </View>
          <SecondaryButton
            label={uploadingAvatar ? 'Uploading Photo...' : 'Change Profile Photo'}
            onPress={() => void handlePickAvatar()}
            disabled={uploadingAvatar}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Editable Profile Details</Text>
          <AppTextInput label="Display Name" value={displayName} onChangeText={setDisplayName} />
          <AppTextInput label="Headline" value={headline} onChangeText={setHeadline} />
          <AppTextInput
            label="Bio"
            value={bio}
            onChangeText={setBio}
            multiline
            numberOfLines={3}
            style={styles.multiline}
          />
          <AppTextInput
            label="Skills (comma-separated)"
            value={skillsRaw}
            onChangeText={setSkillsRaw}
            placeholder="React Native, TypeScript, Cloud"
          />

          {identity.userRole === 'student' ? (
            <>
              <AppTextInput
                label="Current Education"
                value={currentEducation}
                onChangeText={setCurrentEducation}
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Seeking Mentorship</Text>
                <Switch value={seekingMentorship} onValueChange={setSeekingMentorship} />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Seeking Internship</Text>
                <Switch value={seekingInternship} onValueChange={setSeekingInternship} />
              </View>
            </>
          ) : identity.userRole === 'alumni' ? (
            <>
              <AppTextInput label="Current Role" value={currentRole} onChangeText={setCurrentRole} />
              <AppTextInput label="Company" value={company} onChangeText={setCompany} />
              <AppTextInput label="Location" value={location} onChangeText={setLocation} />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Available as Mentor</Text>
                <Switch value={isMentor} onValueChange={setIsMentor} />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Allow Contact Details in Directory</Text>
                <Switch value={contactPermitted} onValueChange={setContactPermitted} />
              </View>
            </>
          ) : null}

          {identity.userRole !== 'admin' ? (
            <PrimaryButton label="Save Profile" loading={saving} onPress={() => void handleSave()} />
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Verified Institutional Fields (Read-Only)</Text>
          <Text style={styles.lockedText}>Institution: {identity.branchName}</Text>
          <Text style={styles.lockedText}>Department: {identity.department}</Text>
          <Text style={styles.lockedText}>Batch: {identity.batchLabel}</Text>
          <Pressable
            onPress={() => void refreshSession(true)}
            style={styles.refreshRow}
          >
            <RefreshCw size={15} color={COLORS.royal} />
            <Text style={styles.refreshText}>Sync Session Claims</Text>
          </Pressable>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 36 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  logoutText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarMeta: { flex: 1, gap: 4 },
  name: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  email: { fontSize: 12, color: COLORS.textMuted },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  switchLabel: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  lockedText: { fontSize: 13, color: COLORS.textMuted },
  refreshRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  refreshText: { fontSize: 13, fontWeight: '700', color: COLORS.royal },
});
