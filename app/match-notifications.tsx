import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../components/Icon';
import { usePersistentBottomNavigationInset } from '../components/PersistentBottomNavigation';
import {
  getMatchPushSettings,
  loadMatchPushTeams,
  saveMatchPushSelection,
  type MatchPushTeam,
} from '../services/matchPush';
import { defaultMatchPushSelection, FORWARD_TEAM, type MatchPushDepth, type MatchPushSelection } from '../services/matchPushPreferences';
import { useStartupFeature } from '../services/startupConfigRuntime';
import { buttonStyles, colors, commonStyles } from '../styles/commonStyles';

const options = [
  { mode: 'forward', label: 'Только «Динамо-Форвард»' },
  { mode: 'all', label: 'Все матчи' },
  { mode: 'teams', label: 'Выбранные команды' },
] as const;

const depthOptions: { value: MatchPushDepth; label: string; summary: string }[] = [
  { value: 'result', label: 'Только результат матча', summary: 'Одно уведомление после финала' },
  { value: 'score', label: 'Изменение счёта матча', summary: 'Начало, финал и голы с авторами и ассистентами' },
  { value: 'all', label: 'Все события матча', summary: 'Также удаления, смены вратарей, тайм-ауты и другие события протокола' },
];

function DepthOptions({ title, value, onChange, disabled }: {
  title: string;
  value: MatchPushDepth;
  onChange: (value: MatchPushDepth) => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {depthOptions.map(option => {
        const checked = value === option.value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked, disabled }}
            disabled={disabled} onPress={() => onChange(option.value)} style={styles.row}>
            <View style={styles.optionText}>
              <Text style={styles.label}>{option.label}</Text>
              <Text style={styles.optionSummary}>{option.summary}</Text>
            </View>
            <Icon name={checked ? 'radio-button-on' : 'radio-button-off'} size={22} color={colors.primary} />
          </Pressable>
        );
      })}
    </View>
  );
}

export default function MatchNotificationsScreen() {
  const router = useRouter();
  const bottomInset = usePersistentBottomNavigationInset();
  const pushEnabled = useStartupFeature('push_notifications');
  const [mode, setMode] = useState<MatchPushSelection['mode']>('forward');
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [forwardDepth, setForwardDepth] = useState(defaultMatchPushSelection.forwardDepth);
  const [otherDepth, setOtherDepth] = useState(defaultMatchPushSelection.otherDepth);
  const [teams, setTeams] = useState<MatchPushTeam[] | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void getMatchPushSettings().then(settings => {
      if (!active) return;
      setEnabled(settings.enabled);
      setMode(settings.selection.mode);
      setTeamIds(settings.selection.mode === 'teams' ? settings.selection.teamIds : []);
      setForwardDepth(settings.selection.forwardDepth);
      setOtherDepth(settings.selection.otherDepth);
    }).catch(() => {
      if (active) setError('Не удалось загрузить подписку на матчи.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    void loadMatchPushTeams().then(list => {
      if (active) setTeams(list);
    }).catch(() => {
      if (active) setTeams([]);
    });
    return () => { active = false; };
  }, [attempt]);

  const save = async () => {
    if (!pushEnabled || enabled === null || saving) return;
    setSaving(true);
    setError('');
    const depth = { forwardDepth, otherDepth };
    const selection: MatchPushSelection = mode === 'teams' ? { mode, teamIds, ...depth } : { mode, ...depth };
    try {
      await saveMatchPushSelection(selection, enabled);
      router.back();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось сохранить выбор.');
      setSaving(false);
    }
  };

  const toggleTeam = (id: string) => {
    setTeamIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  };

  const canEdit = pushEnabled && enabled !== null && !saving;
  const canSave = canEdit && (mode !== 'teams' || teamIds.length > 0);
  const includesForward = mode !== 'teams' || teamIds.includes(FORWARD_TEAM);
  const includesOther = mode === 'all' || (mode === 'teams' && teamIds.some(id => id !== FORWARD_TEAM));
  const unavailableTeams = teams?.length
    ? teamIds.filter(id => !teams.some(team => team.id === id))
    : [];
  return (
    <SafeAreaView edges={['top']} style={commonStyles.container}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={() => router.back()} disabled={saving} hitSlop={12}>
          <Icon name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>Уведомления о матчах</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomInset + 24 }]}>
        {!pushEnabled && <Text style={styles.note}>Матчевые PUSH временно отключены.</Text>}
        {loading && <ActivityIndicator color={colors.primary} />}
        {!loading && enabled === false && (
          <Text style={styles.note}>Будем использовать этот выбор, когда вы включите уведомления о матчах.</Text>
        )}
        {!loading && enabled !== null && (
          <>
            <View style={styles.card}>
              {options.map(option => (
                <Pressable key={option.mode} accessibilityRole="radio" accessibilityState={{ checked: mode === option.mode, disabled: !canEdit }}
                  disabled={!canEdit} onPress={() => setMode(option.mode)} style={styles.row}>
                  <Text style={styles.label}>{option.label}</Text>
                  <Icon name={mode === option.mode ? 'radio-button-on' : 'radio-button-off'} size={22} color={colors.primary} />
                </Pressable>
              ))}
            </View>
            {mode === 'teams' && (
              <View style={styles.card}>
                {teams === null && <ActivityIndicator color={colors.primary} />}
                {teams?.length === 0 && <Text style={styles.note}>Список команд турнира пока недоступен.</Text>}
                {teams?.map(team => {
                  const checked = teamIds.includes(team.id);
                  return (
                    <Pressable key={team.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: !canEdit }}
                      disabled={!canEdit} onPress={() => toggleTeam(team.id)} style={styles.row}>
                      <Text style={styles.label}>{team.name}</Text>
                      <Icon name={checked ? 'checkbox-outline' : 'square-outline'} size={22} color={colors.primary} />
                    </Pressable>
                  );
                })}
                {unavailableTeams.length > 0 && (
                  <Pressable accessibilityRole="button" disabled={!canEdit}
                    onPress={() => setTeamIds(ids => ids.filter(id => !unavailableTeams.includes(id)))} style={styles.row}>
                    <Text style={styles.label}>Удалить из выбора команды вне текущего турнира</Text>
                    <Icon name="close-circle-outline" size={22} color={colors.primary} />
                  </Pressable>
                )}
              </View>
            )}
            {includesForward && (
              <DepthOptions title="Матчи «Динамо-Форварда»" value={forwardDepth} onChange={setForwardDepth} disabled={!canEdit} />
            )}
            {includesOther && (
              <DepthOptions title="Матчи остальных команд" value={otherDepth} onChange={setOtherDepth} disabled={!canEdit} />
            )}
          </>
        )}
        {error !== '' && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!loading && enabled === null && (
          <Pressable accessibilityRole="button" style={buttonStyles.outline} onPress={() => {
            setLoading(true);
            setError('');
            setAttempt(value => value + 1);
          }}>
            <Text style={styles.label}>Повторить</Text>
          </Pressable>
        )}
        {!loading && enabled !== null && (
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canSave }} disabled={!canSave} onPress={save}
            style={[buttonStyles.primary, !canSave && styles.disabled]}>
            {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.save}>Сохранить</Text>}
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { color: colors.text, fontWeight: '800', fontSize: 24, flex: 1 },
  content: { padding: 16, gap: 16 },
  card: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, minHeight: 52, paddingVertical: 8 },
  label: { fontSize: 16, color: colors.text, flexShrink: 1 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.text, paddingTop: 12, paddingBottom: 4 },
  optionText: { flex: 1, gap: 3 },
  optionSummary: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  note: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, paddingVertical: 8 },
  error: { fontSize: 14, lineHeight: 20, color: colors.error },
  disabled: { opacity: 0.45 },
  save: { color: colors.white, fontSize: 16, fontWeight: '700' },
});
