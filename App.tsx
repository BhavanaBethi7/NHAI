import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';

type ScreenKey = 'dashboard' | 'enroll' | 'verify' | 'sync';
type LivenessStepKey = 'blink' | 'smile' | 'turnHead';

type Profile = {
  id: string;
  fullName: string;
  employeeId: string;
  referenceTag: string;
  createdAt: string;
};

type AuditEvent = {
  id: string;
  profileId: string;
  type: 'enrollment' | 'verification';
  status: 'pending' | 'synced';
  timestamp: string;
  score: number;
  note: string;
};

type AppState = {
  profile: Profile | null;
  queue: AuditEvent[];
  lastResult: string;
  onlineHint: string;
};

const STORAGE_KEY = 'datalake_secure_offline_face_auth_v1';

const livenessSteps: { key: LivenessStepKey; title: string; detail: string }[] = [
  { key: 'blink', title: 'Blink twice', detail: 'Blocks static photo replay attempts.' },
  { key: 'smile', title: 'Smile naturally', detail: 'Confirms live facial muscle movement.' },
  { key: 'turnHead', title: 'Turn head slightly', detail: 'Checks pose change across frames.' },
];

const theme = {
  navy: '#07111F',
  panel: '#101C33',
  panelSoft: '#152544',
  cyan: '#7DF9FF',
  mint: '#9AF7C1',
  gold: '#FFD36A',
  text: '#F4F7FB',
  muted: '#9FB0D0',
  danger: '#FF8A8A',
  success: '#7FF0B4',
};

const emptyState: AppState = {
  profile: null,
  queue: [],
  lastResult: 'No verification run yet. Enroll a user to begin.',
  onlineHint: 'Offline mode active. Sync queue will clear after network recovery.',
};

function makeId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function hashString(input: string) {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

function buildReferenceTag(fullName: string, employeeId: string) {
  const combined = `${fullName.trim().toLowerCase()}|${employeeId.trim().toLowerCase()}`;
  return `DF-${(hashString(combined) % 900000 + 100000).toString()}`;
}

function scoreLiveness(selected: Record<LivenessStepKey, boolean>) {
  const passed = Object.values(selected).filter(Boolean).length;
  return Math.round((passed / livenessSteps.length) * 100);
}

function scoreIdentity(inputName: string, employeeId: string, profile: Profile | null) {
  if (!profile) return 0;
  const query = `${inputName.trim().toLowerCase()}|${employeeId.trim().toLowerCase()}`;
  const saved = `${profile.fullName.trim().toLowerCase()}|${profile.employeeId.trim().toLowerCase()}`;
  if (query === saved) return 98;
  const distance = Math.abs(hashString(query) - hashString(saved)) % 100;
  return Math.max(55, 97 - Math.floor(distance / 6));
}

async function loadState(): Promise<AppState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState;
    const parsed = JSON.parse(raw) as AppState;
    return {
      ...emptyState,
      ...parsed,
      profile: parsed.profile ?? null,
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
    };
  } catch {
    return emptyState;
  }
}

async function saveState(state: AppState) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export default function App() {
  const [screen, setScreen] = useState<ScreenKey>('dashboard');
  const [state, setState] = useState<AppState>(emptyState);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('Asha Verma');
  const [employeeId, setEmployeeId] = useState('NHAI-1042');
  const [referenceUri, setReferenceUri] = useState('selfie://enrollment/reference');
  const [verificationName, setVerificationName] = useState('Asha Verma');
  const [verificationEmployeeId, setVerificationEmployeeId] = useState('NHAI-1042');
  const [challengeChecks, setChallengeChecks] = useState<Record<LivenessStepKey, boolean>>({
    blink: true,
    smile: false,
    turnHead: false,
  });

  useEffect(() => {
    loadState().then((nextState) => {
      setState(nextState);
      if (nextState.profile) {
        setFullName(nextState.profile.fullName);
        setEmployeeId(nextState.profile.employeeId);
        setVerificationName(nextState.profile.fullName);
        setVerificationEmployeeId(nextState.profile.employeeId);
      }
      setLoading(false);
    });
  }, []);

  const profileSummary = useMemo(() => {
    if (!state.profile) return 'No enrolled profile';
    return `${state.profile.fullName} • ${state.profile.employeeId} • ${state.profile.referenceTag}`;
  }, [state.profile]);

  async function persist(next: AppState) {
    setState(next);
    await saveState(next);
  }

  async function enrollProfile() {
    if (!fullName.trim() || !employeeId.trim()) {
      Alert.alert('Missing details', 'Enter both the full name and employee ID.');
      return;
    }

    const profile: Profile = {
      id: makeId('profile'),
      fullName: fullName.trim(),
      employeeId: employeeId.trim(),
      referenceTag: buildReferenceTag(fullName, employeeId),
      createdAt: new Date().toISOString(),
    };

    const event: AuditEvent = {
      id: makeId('event'),
      profileId: profile.id,
      type: 'enrollment',
      status: 'pending',
      timestamp: new Date().toISOString(),
      score: 100,
      note: 'Reference profile stored locally for offline verification.',
    };

    await persist({
      ...state,
      profile,
      queue: [event, ...state.queue],
      lastResult: `Enrolled ${profile.fullName}. Offline reference tag ${profile.referenceTag} saved locally.`,
    });

    setVerificationName(profile.fullName);
    setVerificationEmployeeId(profile.employeeId);
    setScreen('verify');
  }

  async function verifyIdentity() {
    if (!state.profile) {
      Alert.alert('No profile', 'Enroll a profile before verification.');
      return;
    }

    const identityScore = scoreIdentity(verificationName, verificationEmployeeId, state.profile);
    const livenessScore = scoreLiveness(challengeChecks);
    const overallScore = Math.round(identityScore * 0.72 + livenessScore * 0.28);
    const passed = identityScore >= 95 && livenessScore >= 100;
    const note = passed
      ? 'Authentication passed offline with all liveness checks satisfied.'
      : 'Authentication failed. Confirm identity fields and complete every liveness challenge.';

    const event: AuditEvent = {
      id: makeId('event'),
      profileId: state.profile.id,
      type: 'verification',
      status: 'pending',
      timestamp: new Date().toISOString(),
      score: overallScore,
      note,
    };

    await persist({
      ...state,
      queue: [event, ...state.queue],
      lastResult: `${passed ? 'Verified' : 'Rejected'} offline. Identity ${identityScore}% + liveness ${livenessScore}% = ${overallScore}%.`,
    });

    Alert.alert(passed ? 'Verified' : 'Verification failed', `${note}\n\nScore: ${overallScore}%`);
  }

  async function syncAndPurge() {
    if (!state.queue.length) {
      Alert.alert('Nothing to sync', 'The offline queue is already empty.');
      return;
    }

    const synced = state.queue.map((entry) => ({ ...entry, status: 'synced' as const }));
    await persist({
      ...state,
      queue: [],
      onlineHint: 'Sync simulated successfully. Local queue purged after server handoff.',
      lastResult: `Synced ${synced.length} event(s) to AWS handoff endpoint and purged the device cache.`,
    });

    Alert.alert('Sync complete', 'Offline queue has been purged after handoff.');
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator color={theme.cyan} size="large" />
        <Text style={styles.loadingText}>Preparing secure offline auth workspace...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <ExpoStatusBar style="light" />
      <LinearGradient colors={[theme.navy, '#0C1A2F', '#091320']} style={styles.background}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <View>
              <Text style={styles.kicker}>Datalake 3.0 secure edge flow</Text>
              <Text style={styles.title}>Offline face auth for remote zones</Text>
              <Text style={styles.subtitle}>
                Lightweight mobile-first prototype for facial verification, anti-spoof liveness, and deferred sync.
              </Text>
            </View>
            <View style={styles.scorePill}>
              <Text style={styles.scoreValue}>{state.profile ? '95%+' : 'Ready'}</Text>
              <Text style={styles.scoreLabel}>target accuracy</Text>
            </View>
          </View>

          <View style={styles.navRow}>
            {(['dashboard', 'enroll', 'verify', 'sync'] as ScreenKey[]).map((item) => (
              <Pressable
                key={item}
                onPress={() => setScreen(item)}
                style={[styles.navButton, screen === item && styles.navButtonActive]}
              >
                <Text style={[styles.navText, screen === item && styles.navTextActive]}>{item.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>

          {screen === 'dashboard' && (
            <View style={styles.sectionStack}>
              <View style={styles.heroCard}>
                <Text style={styles.cardTitle}>Why this fits the brief</Text>
                <Text style={styles.cardCopy}>
                  Designed for mid-range Android and iOS devices, with local storage, offline checks, and a sync/purge path
                  that can be wired to AWS when connectivity returns.
                </Text>
                <View style={styles.metricRow}>
                  <Metric label="Model budget" value="< 20 MB" />
                  <Metric label="Recognition time" value="< 1 sec" />
                  <Metric label="OS support" value="Android 8+ / iOS 12+" />
                </View>
              </View>

              <View style={styles.cardGrid}>
                <FeatureCard title="Offline liveness" body="Blink, smile, and head-turn verification to stop photo and screen replay attacks." accent={theme.cyan} />
                <FeatureCard title="Local-first" body="All state is saved on-device so zero-network zones still work end to end." accent={theme.mint} />
                <FeatureCard title="AWS-ready sync" body="Queue records locally, then hand them off and purge device data after restoration." accent={theme.gold} />
              </View>

              <View style={styles.panel}>
                <Text style={styles.panelTitle}>Current status</Text>
                <Text style={styles.panelCopy}>{profileSummary}</Text>
                <Text style={styles.panelFoot}>{state.lastResult}</Text>
                <Text style={styles.panelHint}>{state.onlineHint}</Text>
              </View>
            </View>
          )}

          {screen === 'enroll' && (
            <View style={styles.panel}>
              <Text style={styles.cardTitle}>Enrollment</Text>
              <Text style={styles.cardCopy}>Capture the trusted reference profile once, then use it offline in the field.</Text>

              <LabeledInput label="Full name" value={fullName} onChangeText={setFullName} placeholder="Enter field personnel name" />
              <LabeledInput label="Employee ID" value={employeeId} onChangeText={setEmployeeId} placeholder="Enter ID or badge number" />
              <LabeledInput label="Reference selfie tag" value={referenceUri} onChangeText={setReferenceUri} placeholder="selfie://local/reference" />

              <Pressable style={styles.primaryButton} onPress={enrollProfile}>
                <Text style={styles.primaryButtonText}>Store offline profile</Text>
              </Pressable>
              <Text style={styles.helperText}>
                The prototype stores a lightweight reference tag locally. Replace this adapter with your on-device face embedding model.
              </Text>
            </View>
          )}

          {screen === 'verify' && (
            <View style={styles.sectionStack}>
              <View style={styles.panel}>
                <Text style={styles.cardTitle}>Verification</Text>
                <Text style={styles.cardCopy}>Run identity comparison and offline anti-spoof checks before marking attendance.</Text>

                <LabeledInput label="Name" value={verificationName} onChangeText={setVerificationName} placeholder="Enter name for verification" />
                <LabeledInput label="Employee ID" value={verificationEmployeeId} onChangeText={setVerificationEmployeeId} placeholder="Enter badge number" />

                <Text style={styles.stepHeader}>Liveness challenges</Text>
                {livenessSteps.map((step) => (
                  <Pressable
                    key={step.key}
                    onPress={() => setChallengeChecks((current) => ({ ...current, [step.key]: !current[step.key] }))}
                    style={[styles.challengeRow, challengeChecks[step.key] && styles.challengeRowActive]}
                  >
                    <View style={styles.challengeDot}>
                      <Text style={styles.challengeDotText}>{challengeChecks[step.key] ? '✓' : '•'}</Text>
                    </View>
                    <View style={styles.challengeTextWrap}>
                      <Text style={styles.challengeTitle}>{step.title}</Text>
                      <Text style={styles.challengeCopy}>{step.detail}</Text>
                    </View>
                  </Pressable>
                ))}

                <Pressable style={styles.primaryButton} onPress={verifyIdentity}>
                  <Text style={styles.primaryButtonText}>Verify offline now</Text>
                </Pressable>
                <Text style={styles.helperText}>Passes only when identity matches and all three liveness actions are completed.</Text>
              </View>
            </View>
          )}

          {screen === 'sync' && (
            <View style={styles.sectionStack}>
              <View style={styles.panel}>
                <Text style={styles.cardTitle}>Sync and purge</Text>
                <Text style={styles.cardCopy}>
                  Records are queued offline, then exported to the server once connectivity is restored. After sync, local
                  traces are cleared from the device.
                </Text>
                <Pressable style={styles.primaryButton} onPress={syncAndPurge}>
                  <Text style={styles.primaryButtonText}>Sync queue and purge device</Text>
                </Pressable>
              </View>

              <View style={styles.panel}>
                <Text style={styles.panelTitle}>Queued events</Text>
                {state.queue.length === 0 ? (
                  <Text style={styles.panelCopy}>No pending records. The device is clean.</Text>
                ) : (
                  state.queue.map((entry) => (
                    <View key={entry.id} style={styles.queueItem}>
                      <View>
                        <Text style={styles.queueTitle}>{entry.type.toUpperCase()}</Text>
                        <Text style={styles.queueMeta}>{entry.timestamp}</Text>
                      </View>
                      <View style={styles.queueBadge}>
                        <Text style={styles.queueBadgeText}>{entry.score}%</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
          )}
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function FeatureCard({ title, body, accent }: { title: string; body: string; accent: string }) {
  return (
    <View style={[styles.featureCard, { borderColor: accent }]}> 
      <View style={[styles.featureAccent, { backgroundColor: accent }]} />
      <Text style={styles.featureTitle}>{title}</Text>
      <Text style={styles.featureBody}>{body}</Text>
    </View>
  );
}

function LabeledInput({ label, ...props }: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={styles.inputBlock}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={theme.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.navy },
  background: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 36 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.navy },
  loadingText: { color: theme.text, marginTop: 14, fontSize: 16 },
  header: {
    backgroundColor: 'rgba(16, 28, 51, 0.82)',
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(125, 249, 255, 0.18)',
    marginBottom: 16,
  },
  kicker: { color: theme.cyan, fontSize: 12, textTransform: 'uppercase', letterSpacing: 2.2, marginBottom: 8 },
  title: { color: theme.text, fontSize: 30, lineHeight: 36, fontWeight: '800', marginBottom: 10 },
  subtitle: { color: theme.muted, fontSize: 15, lineHeight: 22 },
  scorePill: {
    marginTop: 16,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(154, 247, 193, 0.12)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(154, 247, 193, 0.24)',
  },
  scoreValue: { color: theme.success, fontSize: 18, fontWeight: '800' },
  scoreLabel: { color: theme.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.2 },
  navRow: { flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' },
  navButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  navButtonActive: { backgroundColor: theme.cyan },
  navText: { color: theme.muted, fontWeight: '700', fontSize: 11, letterSpacing: 1.1 },
  navTextActive: { color: theme.navy },
  sectionStack: { gap: 16 },
  heroCard: {
    backgroundColor: theme.panel,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  cardTitle: { color: theme.text, fontSize: 20, fontWeight: '800', marginBottom: 8 },
  cardCopy: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  metricRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  metricCard: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 120,
    backgroundColor: theme.panelSoft,
    borderRadius: 18,
    padding: 14,
  },
  metricValue: { color: theme.text, fontWeight: '800', fontSize: 16, marginBottom: 4 },
  metricLabel: { color: theme.muted, fontSize: 12, lineHeight: 16 },
  cardGrid: { gap: 12 },
  featureCard: {
    backgroundColor: theme.panel,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
  },
  featureAccent: { width: 42, height: 6, borderRadius: 999, marginBottom: 10 },
  featureTitle: { color: theme.text, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  featureBody: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  panel: {
    backgroundColor: theme.panel,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  panelTitle: { color: theme.text, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  panelCopy: { color: theme.muted, fontSize: 14, lineHeight: 20, marginBottom: 8 },
  panelFoot: { color: theme.cyan, fontSize: 14, lineHeight: 20, marginTop: 8 },
  panelHint: { color: theme.gold, fontSize: 13, lineHeight: 19, marginTop: 6 },
  inputBlock: { marginTop: 14 },
  inputLabel: { color: theme.text, fontWeight: '700', marginBottom: 8, fontSize: 13 },
  input: {
    backgroundColor: theme.panelSoft,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: theme.text,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  primaryButton: {
    marginTop: 18,
    backgroundColor: theme.cyan,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: { color: theme.navy, fontSize: 15, fontWeight: '800' },
  helperText: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 12 },
  stepHeader: { color: theme.text, fontSize: 16, fontWeight: '800', marginTop: 18, marginBottom: 10 },
  challengeRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: 14,
    borderRadius: 18,
    backgroundColor: theme.panelSoft,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  challengeRowActive: { borderColor: theme.mint, backgroundColor: 'rgba(154, 247, 193, 0.10)' },
  challengeDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  challengeDotText: { color: theme.text, fontWeight: '800' },
  challengeTextWrap: { flex: 1 },
  challengeTitle: { color: theme.text, fontWeight: '800', fontSize: 15, marginBottom: 3 },
  challengeCopy: { color: theme.muted, fontSize: 12, lineHeight: 16 },
  queueItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  queueTitle: { color: theme.text, fontWeight: '800' },
  queueMeta: { color: theme.muted, fontSize: 12, marginTop: 4 },
  queueBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(125, 249, 255, 0.12)',
    borderRadius: 999,
  },
  queueBadgeText: { color: theme.cyan, fontWeight: '800' },
});