import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedPressable } from '../components/ui';
import type { Catalogue, WorkerFieldErrors } from './profile';
import {
  ONBOARDING_COLORS,
  OnboardingBottomSheet,
  tradeIconName,
} from './onboardingTheme';

export function TradeAndSkillsSection({
  trades,
  tradeId,
  skillIds,
  experienceYears,
  disabled = false,
  errors,
  onChangeTrade,
  onToggleSkill,
  onChangeExperience,
}: {
  trades: Catalogue['trades'];
  tradeId: string | null;
  skillIds: string[];
  experienceYears: number | null;
  disabled?: boolean;
  errors?: WorkerFieldErrors;
  onChangeTrade: (nextTradeId: string, retainedSkillIds: string[]) => void;
  onToggleSkill: (skillId: string) => void;
  onChangeExperience: (nextYears: number | null) => void;
}) {
  const [tradeSheetOpen, setTradeSheetOpen] = useState(false);
  const [tradeSearch, setTradeSearch] = useState('');
  const [skillSearch, setSkillSearch] = useState('');
  const [tradeSwitchNotice, setTradeSwitchNotice] = useState('');

  const selectedTrade = trades.find((t) => t.id === tradeId);

  const filteredTrades = useMemo(() => {
    const q = tradeSearch.trim().toLocaleLowerCase();
    if (!q) return trades;
    return trades.filter(
      (t) =>
        t.name.toLocaleLowerCase().includes(q) ||
        t.code.toLocaleLowerCase().includes(q),
    );
  }, [tradeSearch, trades]);

  const tradeSkills = useMemo(
    () => selectedTrade?.skills ?? [],
    [selectedTrade],
  );
  const filteredSkills = useMemo(() => {
    const q = skillSearch.trim().toLocaleLowerCase();
    if (!q) return tradeSkills;
    return tradeSkills.filter((s) => s.name.toLocaleLowerCase().includes(q));
  }, [skillSearch, tradeSkills]);

  const numericExp =
    typeof experienceYears === 'number' && Number.isFinite(experienceYears)
      ? experienceYears
      : null;

  const handleAdjustExperience = (delta: number) => {
    if (disabled) return;
    const base = numericExp === null ? 0 : Math.trunc(numericExp);
    const next = Math.min(80, Math.max(0, base + delta));
    onChangeExperience(next);
  };

  return (
    <View style={styles.section}>
      {/* Primary Trade Searchable Bottom Sheet Trigger */}
      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>Primary trade</Text>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Primary trade: ${selectedTrade?.name ?? 'Choose your trade'}`}
          accessibilityHint="Opens searchable list of trades"
          disabled={disabled}
          onPress={() => {
            setTradeSearch('');
            setTradeSheetOpen(true);
          }}
          style={[
            styles.tradeTrigger,
            !!errors?.tradeId && styles.inputErrorBorder,
            disabled && { opacity: 0.6 },
          ]}
        >
          <View style={styles.tradeIconBox}>
            <Ionicons
              name={tradeIconName(selectedTrade?.code, selectedTrade?.name)}
              size={20}
              color={ONBOARDING_COLORS.ink}
            />
          </View>
          <View style={styles.tradeTriggerCopy}>
            <Text style={styles.tradeTriggerValue}>
              {selectedTrade?.name ?? 'Select your primary trade'}
            </Text>
            <Text style={styles.tradeTriggerHint}>
              {selectedTrade
                ? `${selectedTrade.skills.length} skills available · Tap to change`
                : 'Search and pick your main craft'}
            </Text>
          </View>
          <Ionicons
            name="chevron-down"
            size={20}
            color={ONBOARDING_COLORS.secondary}
          />
        </AnimatedPressable>
        {!!errors?.tradeId && (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {errors.tradeId}
          </Text>
        )}
      </View>

      {!!tradeSwitchNotice && (
        <View style={styles.switchNotice}>
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={ONBOARDING_COLORS.ink}
          />
          <Text style={styles.switchNoticeText}>{tradeSwitchNotice}</Text>
        </View>
      )}

      {/* Dynamic Skills & Sub-skills */}
      <View style={styles.fieldBlock}>
        <View style={styles.skillsHeaderRow}>
          <Text style={styles.fieldLabel}>Skills and sub-skills</Text>
          {selectedTrade ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>
                {skillIds.length} selected
              </Text>
            </View>
          ) : null}
        </View>

        {!selectedTrade ? (
          <View style={styles.emptySkillsBox}>
            <Ionicons
              name="construct-outline"
              size={18}
              color={ONBOARDING_COLORS.secondary}
            />
            <Text style={styles.emptySkillsText}>
              Select your primary trade above to choose matching skills.
            </Text>
          </View>
        ) : (
          <View style={styles.skillsCard}>
            {tradeSkills.length > 6 && (
              <View style={styles.skillSearchBox}>
                <Ionicons
                  name="search-outline"
                  size={16}
                  color={ONBOARDING_COLORS.secondary}
                />
                <TextInput
                  accessibilityLabel="Search skills"
                  value={skillSearch}
                  onChangeText={setSkillSearch}
                  placeholder={`Search ${selectedTrade.name} skills…`}
                  placeholderTextColor={ONBOARDING_COLORS.secondary}
                  style={styles.searchTextInput}
                />
                {skillSearch.length > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear skill search"
                    onPress={() => setSkillSearch('')}
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={ONBOARDING_COLORS.secondary}
                    />
                  </Pressable>
                )}
              </View>
            )}

            <View style={styles.chipsWrap}>
              {filteredSkills.length === 0 ? (
                <Text style={styles.emptySkillsText}>
                  No skills match your search.
                </Text>
              ) : (
                filteredSkills.map((skill) => {
                  const selected = skillIds.includes(skill.id);
                  return (
                    <Pressable
                      key={skill.id}
                      accessibilityRole="checkbox"
                      accessibilityLabel={skill.name}
                      accessibilityState={{ checked: selected }}
                      disabled={disabled}
                      onPress={() => onToggleSkill(skill.id)}
                      style={[
                        styles.skillChip,
                        selected && styles.skillChipSelected,
                        disabled && { opacity: 0.6 },
                      ]}
                    >
                      <Ionicons
                        name={
                          selected ? 'checkmark-circle' : 'add-circle-outline'
                        }
                        size={17}
                        color={
                          selected
                            ? ONBOARDING_COLORS.ink
                            : ONBOARDING_COLORS.secondary
                        }
                      />
                      <Text
                        style={[
                          styles.skillChipText,
                          selected && styles.skillChipTextSelected,
                        ]}
                      >
                        {skill.name}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </View>
          </View>
        )}

        {!!errors?.skillIds && (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {errors.skillIds}
          </Text>
        )}
      </View>

      {/* Years of Experience Stepper + Manual Numeric Input (0-80) */}
      <View style={styles.fieldBlock}>
        <View style={styles.skillsHeaderRow}>
          <Text style={styles.fieldLabel}>Years of experience</Text>
          <Text style={styles.rangeLabel}>0–80 years</Text>
        </View>
        <View
          style={[
            styles.stepperContainer,
            !!errors?.experienceYears && styles.inputErrorBorder,
          ]}
        >
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Decrease experience"
            disabled={disabled || (numericExp !== null && numericExp <= 0)}
            onPress={() => handleAdjustExperience(-1)}
            style={[
              styles.stepBtn,
              (disabled || (numericExp !== null && numericExp <= 0)) &&
                styles.stepBtnDisabled,
            ]}
          >
            <Ionicons name="remove" size={20} color={ONBOARDING_COLORS.ink} />
          </AnimatedPressable>

          <View style={styles.expInputMiddle}>
            <TextInput
              accessibilityLabel="Years of experience"
              value={numericExp !== null ? String(numericExp) : ''}
              onChangeText={(raw) => {
                const digits = raw.replace(/[^0-9]/g, '');
                if (!digits) {
                  onChangeExperience(null);
                  return;
                }
                const parsed = Number(digits);
                if (Number.isFinite(parsed)) {
                  onChangeExperience(
                    Math.min(80, Math.max(0, Math.trunc(parsed))),
                  );
                }
              }}
              keyboardType="number-pad"
              maxLength={2}
              editable={!disabled}
              placeholder="0"
              placeholderTextColor={ONBOARDING_COLORS.secondary}
              style={styles.expNumericInput}
            />
            <Text style={styles.expUnitLabel}>
              {numericExp === 1 ? 'year' : 'years'}
            </Text>
          </View>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Increase experience"
            disabled={disabled || (numericExp !== null && numericExp >= 80)}
            onPress={() => handleAdjustExperience(1)}
            style={[
              styles.stepBtn,
              (disabled || (numericExp !== null && numericExp >= 80)) &&
                styles.stepBtnDisabled,
            ]}
          >
            <Ionicons name="add" size={20} color={ONBOARDING_COLORS.ink} />
          </AnimatedPressable>
        </View>
        {!!errors?.experienceYears && (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {errors.experienceYears}
          </Text>
        )}
      </View>

      {/* Searchable Primary Trade Bottom Sheet */}
      <OnboardingBottomSheet
        visible={tradeSheetOpen}
        onClose={() => setTradeSheetOpen(false)}
        title="Select your primary trade"
        subtitle="Choose the main trade customers can hire you for."
        closeLabel="Close trade picker"
      >
        <View style={styles.sheetSearchBar}>
          <Ionicons
            name="search-outline"
            size={18}
            color={ONBOARDING_COLORS.secondary}
          />
          <TextInput
            accessibilityLabel="Search trades"
            value={tradeSearch}
            onChangeText={setTradeSearch}
            placeholder="Search trades by name…"
            placeholderTextColor={ONBOARDING_COLORS.secondary}
            autoCapitalize="none"
            style={styles.searchTextInput}
          />
          {tradeSearch.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear trade search"
              onPress={() => setTradeSearch('')}
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={ONBOARDING_COLORS.secondary}
              />
            </Pressable>
          )}
        </View>

        {filteredTrades.length === 0 ? (
          <View style={styles.emptySearchState}>
            <Ionicons
              name="search-outline"
              size={24}
              color={ONBOARDING_COLORS.secondary}
            />
            <Text style={styles.emptySkillsText}>
              No matching trades found for &ldquo;{tradeSearch}&rdquo;.
            </Text>
          </View>
        ) : (
          filteredTrades.map((item) => {
            const selected = item.id === tradeId;
            return (
              <AnimatedPressable
                key={item.id}
                accessibilityRole="radio"
                accessibilityLabel={item.name}
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  const compatibleSkillSet = new Set(
                    item.skills.map((s) => s.id),
                  );
                  const retained = skillIds.filter((id) =>
                    compatibleSkillSet.has(id),
                  );
                  const hadIncompatible =
                    item.id !== tradeId && retained.length < skillIds.length;
                  onChangeTrade(item.id, retained);
                  setSkillSearch('');
                  setTradeSheetOpen(false);
                  setTradeSwitchNotice(
                    hadIncompatible
                      ? `Updated trade to ${item.name} and cleared incompatible skills. Select skills for ${item.name}.`
                      : '',
                  );
                }}
                style={[
                  styles.tradeOptionRow,
                  selected && styles.tradeOptionRowSelected,
                ]}
              >
                <View
                  style={[
                    styles.tradeOptionIcon,
                    selected && styles.tradeOptionIconSelected,
                  ]}
                >
                  <Ionicons
                    name={tradeIconName(item.code, item.name)}
                    size={20}
                    color={ONBOARDING_COLORS.ink}
                  />
                </View>
                <View style={styles.tradeTriggerCopy}>
                  <Text style={styles.tradeOptionName}>{item.name}</Text>
                  <Text style={styles.tradeOptionCount}>
                    {item.skills.length} supported{' '}
                    {item.skills.length === 1 ? 'skill' : 'skills'}
                  </Text>
                </View>
                <Ionicons
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={
                    selected
                      ? ONBOARDING_COLORS.ink
                      : ONBOARDING_COLORS.secondary
                  }
                />
              </AnimatedPressable>
            );
          })
        )}

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Cancel trade selection"
          onPress={() => setTradeSheetOpen(false)}
          style={styles.cancelSheetBtn}
        >
          <Text style={styles.cancelSheetText}>Cancel</Text>
        </AnimatedPressable>
      </OnboardingBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 16,
  },
  fieldBlock: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  rangeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ONBOARDING_COLORS.secondary,
  },
  tradeTrigger: {
    minHeight: 60,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tradeIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: ONBOARDING_COLORS.yellowSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tradeTriggerCopy: {
    flex: 1,
    gap: 2,
  },
  tradeTriggerValue: {
    fontSize: 15.5,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  tradeTriggerHint: {
    fontSize: 12,
    color: ONBOARDING_COLORS.secondary,
  },
  switchNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.yellow,
    borderRadius: 12,
    padding: 10,
  },
  switchNoticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.ink,
  },
  skillsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  countBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.yellowSoft,
  },
  countBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  emptySkillsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
  },
  emptySkillsText: {
    flex: 1,
    fontSize: 13,
    color: ONBOARDING_COLORS.secondary,
  },
  skillsCard: {
    gap: 10,
  },
  skillSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    borderRadius: 12,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    paddingHorizontal: 12,
    minHeight: 42,
  },
  searchTextInput: {
    flex: 1,
    minHeight: 40,
    fontSize: 14.5,
    color: ONBOARDING_COLORS.ink,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  skillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    minHeight: 40,
  },
  skillChipSelected: {
    backgroundColor: ONBOARDING_COLORS.yellowSoft,
    borderColor: ONBOARDING_COLORS.yellow,
  },
  skillChipText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.secondary,
  },
  skillChipTextSelected: {
    color: ONBOARDING_COLORS.ink,
    fontWeight: '700',
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    padding: 6,
    gap: 8,
  },
  stepBtn: {
    width: 46,
    height: 46,
    borderRadius: 11,
    backgroundColor: ONBOARDING_COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    opacity: 0.5,
  },
  expInputMiddle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  expNumericInput: {
    minWidth: 44,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '800',
    color: ONBOARDING_COLORS.ink,
    paddingVertical: 4,
  },
  expUnitLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: ONBOARDING_COLORS.secondary,
  },
  inputErrorBorder: {
    borderColor: ONBOARDING_COLORS.error,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.error,
  },
  sheetSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  emptySearchState: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  tradeOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.background,
    minHeight: 62,
  },
  tradeOptionRowSelected: {
    borderColor: ONBOARDING_COLORS.yellow,
    backgroundColor: ONBOARDING_COLORS.yellowTint,
  },
  tradeOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tradeOptionIconSelected: {
    backgroundColor: ONBOARDING_COLORS.yellowSoft,
  },
  tradeOptionName: {
    fontSize: 15.5,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  tradeOptionCount: {
    fontSize: 12,
    color: ONBOARDING_COLORS.secondary,
  },
  cancelSheetBtn: {
    marginTop: 4,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelSheetText: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
});
