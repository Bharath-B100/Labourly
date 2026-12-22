import { ScheduleCalendar, dateKey } from '../../components/ScheduleCalendar';
import { PageHeading, GlassCard } from '../../components/theme';
import {
  JobLocationPicker,
  jobLocationPayloadFields,
  type JobLocation,
} from '../../location/JobLocationPicker';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getTrades,
  postRequirement,
  updateRequirementStatus,
  Trade,
} from '../../api/marketplace';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useDraftNavigationGuard } from '../../navigation/DraftNavigationGuard';
import { apiJson } from '../../api/client';
import { useSession } from '../../auth/session';
import { z } from 'zod';
import { Action, Screen, Input, AnimatedPressable } from '../../components/ui';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAppLanguage } from '../../hooks/useAppLanguage';

const QUICK_JOB_TEMPLATES = [
  {
    key: 'carpenter',
    label: 'Door & cupboard work',
    icon: 'hammer-outline',
    chip: '🪵 Door & Cupboard Work',
    title: 'Wooden Door & Cupboard Carpentry',
    description:
      'Door frame alignment, hinge fitting, and cupboard woodwork needed. Wood and screws available at site.',
    tradeMatch: 'carpent',
  },
  {
    key: 'plumber',
    label: 'Pipe & tap repair',
    icon: 'water-outline',
    chip: '🔧 Pipe & Tap Repair',
    title: 'Bathroom Pipe & Tap Plumbing Fix',
    description:
      'Leaking bathroom tap and PVC pipe joint replacement needed. Water supply can be shut off during work.',
    tradeMatch: 'plumb',
  },
  {
    key: 'electrician',
    label: 'Wiring & fan install',
    icon: 'flash-outline',
    chip: '⚡ Wiring & Fan Install',
    title: 'Home Electrical Wiring & Fan Fitting',
    description:
      'Ceiling fan installation and switchboard wiring check for two rooms.',
    tradeMatch: 'electr',
  },
  {
    key: 'mason',
    label: 'Wall masonry',
    icon: 'construct-outline',
    chip: '🧱 Wall Masonry',
    title: 'Wall Plastering & Masonry Repair',
    description:
      'Cement plastering and brickwork repair for compound wall. Sand and cement are ready on site.',
    tradeMatch: 'mason',
  },
  {
    key: 'painter',
    label: 'Room painting',
    icon: 'color-palette-outline',
    chip: '🎨 Room Painting',
    title: 'Interior Room Wall Painting',
    description:
      'Interior primer and two-coat wall painting for two bedrooms. Paint buckets provided.',
    tradeMatch: 'paint',
  },
] as const;

const SITE_CONDITIONS = [
  'Materials provided by owner',
  'Electricity available at site',
  'Worksite photos ready to share in chat',
] as const;
const MIN_WORKERS = 1;
const MAX_WORKERS = 10000;
const START_TIME_OPTIONS = [
  '08:00',
  '09:00',
  '10:00',
  '12:00',
  '14:00',
  '16:00',
  '18:00',
];

function tradeIcon(
  name: string,
): React.ComponentProps<typeof Ionicons>['name'] {
  const normalized = name.toLowerCase();
  if (normalized.includes('carpent') || normalized.includes('wood'))
    return 'hammer-outline';
  if (normalized.includes('plumb')) return 'water-outline';
  if (normalized.includes('electric')) return 'flash-outline';
  if (normalized.includes('paint')) return 'color-palette-outline';
  if (normalized.includes('mason') || normalized.includes('brick'))
    return 'construct-outline';
  return 'people-outline';
}

function TradePickerSheet({
  visible,
  trades,
  selectedId,
  loading,
  error,
  onClose,
  onRetry,
  onSelect,
}: {
  visible: boolean;
  trades: Trade[];
  selectedId: string;
  loading: boolean;
  error: string;
  onClose: () => void;
  onRetry: () => void;
  onSelect: (trade: Trade) => void;
}) {
  const [query, setQuery] = useState('');
  const close = () => {
    setQuery('');
    onClose();
  };
  const matches = trades.filter((trade) =>
    `${trade.name} ${trade.skills?.map((skill) => skill.name).join(' ') ?? ''}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: 'rgba(15,23,42,0.48)',
        }}
      >
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Close trade selector"
          onPress={close}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: '82%',
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 28,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            backgroundColor: '#FFFFFF',
            gap: 12,
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 42,
              height: 4,
              borderRadius: 4,
              backgroundColor: '#D1D5DB',
            }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{ fontSize: 21, fontWeight: '800', color: '#202326' }}
              >
                Choose a trade
              </Text>
              <Text style={{ color: '#64748B', fontSize: 13 }}>
                Pick the kind of work you need done.
              </Text>
            </View>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Close trade selector"
              onPress={close}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#F3F4F6',
              }}
            >
              <Ionicons name="close" size={22} color="#202326" />
            </AnimatedPressable>
          </View>
          <View
            style={{
              minHeight: 50,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 14,
              borderWidth: 1,
              borderColor: '#E5E7EB',
              borderRadius: 14,
            }}
          >
            <Ionicons name="search-outline" size={20} color="#64748B" />
            <TextInput
              accessibilityLabel="Search trades"
              placeholder="Search trades or skills"
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              style={{ flex: 1, minHeight: 48, color: '#202326', fontSize: 15 }}
            />
          </View>
          {loading ? (
            <Text style={{ paddingVertical: 12, color: '#64748B' }}>
              Loading available trades…
            </Text>
          ) : null}
          {!!error && (
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="alert" style={{ color: '#B42318' }}>
                {error}
              </Text>
              <Action
                label="Retry trades"
                variant="secondary"
                onPress={onRetry}
              />
            </View>
          )}
          {!loading && !error && matches.length === 0 ? (
            <Text style={{ paddingVertical: 12, color: '#64748B' }}>
              No trades found. Try another word.
            </Text>
          ) : null}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
          >
            {matches.map((trade) => {
              const selected = trade.id === selectedId;
              return (
                <AnimatedPressable
                  key={trade.id}
                  accessibilityRole="radio"
                  accessibilityLabel={trade.name}
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    setQuery('');
                    onSelect(trade);
                  }}
                  style={{
                    minHeight: 64,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: selected ? '#F2B800' : '#E5E7EB',
                    backgroundColor: selected ? '#FFF8DB' : '#FFFFFF',
                  }}
                >
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? '#FFE58A' : '#F3F4F6',
                    }}
                  >
                    <Ionicons
                      name={tradeIcon(trade.name)}
                      size={22}
                      color="#202326"
                    />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: '#202326',
                        fontSize: 15,
                        fontWeight: '800',
                      }}
                    >
                      {trade.name}
                    </Text>
                    <Text style={{ color: '#64748B', fontSize: 12 }}>
                      {trade.skills?.length ?? 0} skills available
                    </Text>
                  </View>
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'chevron-forward'}
                    size={21}
                    color={selected ? '#168A55' : '#64748B'}
                  />
                </AnimatedPressable>
              );
            })}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const formSchema = z.object({
  title: z.string().min(5, 'Title must be at least 5 characters'),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  tradeId: z.string().min(1, 'Please select a trade'),
  skillIds: z.array(z.string()).min(1, 'Please select at least one skill'),
  workerCount: z
    .number()
    .min(1, 'Choose at least 1 worker')
    .max(MAX_WORKERS, `You can request up to ${MAX_WORKERS} workers.`),
  durationDays: z.number().min(1, 'Duration must be at least 1 day'),
  startsInDays: z.number().min(0, 'Start day must be valid'),
});

export default function PostRequirementScreen() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const [generation, setGeneration] = useState(0);
  useFocusEffect(useCallback(() => () => setGeneration((v) => v + 1), []));
  return (
    <RequirementEditor
      key={`${editId ?? 'create'}:${generation}`}
      onDiscard={() => setGeneration((v) => v + 1)}
    />
  );
}
function RequirementEditor({ onDiscard }: { onDiscard: () => void }) {
  const router = useRouter();
  const isBrowseOnlyProfile = useSession(
    (s) =>
      s.session?.onboardingState === 'IN_PROGRESS' &&
      s.session?.onboardingStep === 'BROWSE_READY',
  );
  const { features } = useAppConfig();
  const { t } = useAppLanguage();
  const { editId } = useLocalSearchParams<{ editId?: string }>();

  const [baseline, setBaseline] = useState(
    JSON.stringify({
      title: '',
      description: '',
      tradeId: '',
      skillIds: [],
      workerCount: '1',
      location: null,
      startsInDays: '1',
      durationDays: '2',
      budget: '',
      startDate: '',
      startTime: '09:00',
    }),
  );
  const saved = useRef(false);
  const saving = useRef(false);
  const [version, setVersion] = useState<number | null>(null);
  const [budget, setBudget] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [currentLocation, setCurrentLocation] = useState('');
  const [draftError, setDraftError] = useState('');
  const [draftLoaded, setDraftLoaded] = useState(!editId);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState('');
  const [tradePickerOpen, setTradePickerOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  // Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tradeId, setTradeId] = useState('');
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [workerCount, setWorkerCount] = useState('1');
  const [location, setLocation] = useState<JobLocation | null>(null);
  const [startsInDays, setStartsInDays] = useState('1'); // Tomorrow
  const [durationDays, setDurationDays] = useState('2');
  const [scheduleExpanded, setScheduleExpanded] = useState(false);
  const [optionalDetailsExpanded, setOptionalDetailsExpanded] = useState(false);

  const loadTrades = useCallback(async () => {
    setCatalogueLoading(true);
    setCatalogueError('');
    try {
      setTrades(await getTrades());
    } catch {
      setCatalogueError('Could not load trades. Please try again.');
    } finally {
      setCatalogueLoading(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    getTrades()
      .then((catalogue) => {
        if (active) setTrades(catalogue);
      })
      .catch(() => {
        if (active)
          setCatalogueError('Could not load trades. Please try again.');
      })
      .finally(() => {
        if (active) setCatalogueLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const snapshot = JSON.stringify({
    title,
    description,
    tradeId,
    skillIds,
    workerCount,
    location,
    startsInDays,
    durationDays,
    budget,
    startDate,
    startTime,
  });
  useEffect(() => {
    if (!editId) return;
    let active = true;
    apiJson<any>(`/api/v1/requirements/${editId}/draft`)
      .then((d) => {
        if (!active) return;
        const start = new Date(d.starts_at);
        const date = [
          start.getFullYear(),
          String(start.getMonth() + 1).padStart(2, '0'),
          String(start.getDate()).padStart(2, '0'),
        ].join('-');
        const time = [
          String(start.getHours()).padStart(2, '0'),
          String(start.getMinutes()).padStart(2, '0'),
        ].join(':');
        setTitle(d.title);
        setDescription(d.description);
        setOptionalDetailsExpanded(
          SITE_CONDITIONS.some((condition) =>
            d.description.includes(condition),
          ) || d.budget != null,
        );
        setTradeId(d.category_id);
        setSkillIds(d.skill_ids);
        setWorkerCount(String(d.worker_count));
        setBudget(d.budget == null ? '' : String(d.budget));
        setVersion(d.edit_version);
        setStartDate(date);
        setStartTime(time);
        setDurationDays(
          String((new Date(d.ends_at).getTime() - start.getTime()) / 86400000),
        );
        const savedLoc = d.location_source
          ? {
              locationSource: d.location_source,
              locationStateId: d.location_state_id,
              locationCityId: d.location_city_id,
              lat: d.lat,
              lng: d.lng,
              city: d.city,
              district: d.district ?? '',
              stateCode: d.state_code,
            }
          : null;
        setLocation(savedLoc);
        setCurrentLocation(
          `${d.city}, ${d.state_code} · ${d.lat}, ${d.lng}. ${d.location_source ? 'Canonical location loaded' : 'Legacy location — canonical identity not confirmed. Confirm the job location below before saving.'}`,
        );
        setBaseline(
          JSON.stringify({
            title: d.title,
            description: d.description,
            tradeId: d.category_id,
            skillIds: d.skill_ids,
            workerCount: String(d.worker_count),
            location: savedLoc,
            startsInDays: '1',
            durationDays: String(
              (new Date(d.ends_at).getTime() - start.getTime()) / 86400000,
            ),
            budget: d.budget == null ? '' : String(d.budget),
            startDate: date,
            startTime: time,
          }),
        );
        setDraftLoaded(true);
      })
      .catch((e) => {
        if (active) setDraftError(e.message || 'Could not load draft.');
      });
    return () => {
      active = false;
    };
  }, [editId]);
  const leaveEditor = () => {
    if (editId)
      router.replace({ pathname: '/requirement/[id]', params: { id: editId } });
    else router.replace('/requirements');
  };
  const requestExit = useDraftNavigationGuard({
    dirty: draftLoaded && !!baseline && baseline !== snapshot,
    saved,
    discard: onDiscard,
    leave: leaveEditor,
  });
  const selectedTrade = trades.find((t) => t.id === tradeId);
  const { width, fontScale } = useWindowDimensions();
  const stackedTradeFields = width < 380 || fontScale >= 1.35;
  const scheduleDate = (() => {
    const date = editId ? new Date(`${startDate}T12:00:00`) : new Date();
    if (!editId) date.setDate(date.getDate() + (Number(startsInDays) || 0));
    return date;
  })();
  const scheduleSummary = Number.isNaN(scheduleDate.getTime())
    ? 'Choose a start date'
    : scheduleDate.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });

  const toggleSkill = (id: string) => {
    setSkillIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const applyTemplate = (template: (typeof QUICK_JOB_TEMPLATES)[number]) => {
    const matched = trades.find((trade) =>
      trade.name.toLowerCase().includes(template.tradeMatch),
    );
    if (!matched) {
      setFormError(
        `The ${template.label} template is unavailable because its trade is not in the current catalogue.`,
      );
      return;
    }
    const apply = () => {
      setTitle(template.title);
      setDescription(template.description);
      setTradeId(matched.id);
      setSkillIds(matched.skills?.[0] ? [matched.skills[0].id] : []);
      setSelectedTemplate(template.key);
      setFormError('');
    };
    if (title.trim() || description.trim() || tradeId || skillIds.length) {
      Alert.alert(
        'Replace current job details?',
        `Use “${template.label}” and replace the title, description, trade, and skills you entered?`,
        [
          { text: 'Keep my details', style: 'cancel' },
          { text: 'Use template', onPress: apply },
        ],
      );
      return;
    }
    apply();
  };

  const adjustWorkerCount = (difference: number) => {
    setWorkerCount((current) =>
      String(
        Math.max(
          MIN_WORKERS,
          Math.min(
            MAX_WORKERS,
            (Number.parseInt(current, 10) || MIN_WORKERS) + difference,
          ),
        ),
      ),
    );
  };

  const handleSubmit = async (publishAfterSaving = false) => {
    if (isBrowseOnlyProfile) {
      Alert.alert(
        'Complete Hire Profile First',
        'Add your name and customer profile details before posting a job requirement.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Complete Profile',
            onPress: () => router.push('/complete-profile'),
          },
        ],
      );
      return;
    }
    if (saving.current || saved.current) return;
    saving.current = true;
    setFormError('');
    try {
      if (!location) throw new Error('Choose and confirm the job location.');
      const parsedStartsIn = parseInt(startsInDays) || 0;
      const parsedDuration = Number(durationDays);

      const data = {
        title,
        description,
        tradeId,
        skillIds,
        workerCount: parseInt(workerCount) || 0,
        durationDays: parsedDuration,
        startsInDays: parsedStartsIn,
      };

      formSchema.parse(data);

      setLoading(true);
      const startsAt = editId
        ? new Date(`${startDate}T${startTime}`)
        : new Date();
      if (!editId) {
        startsAt.setDate(startsAt.getDate() + parsedStartsIn);
        const [hours, minutes] = startTime.split(':').map(Number);
        startsAt.setHours(hours ?? 9, minutes ?? 0, 0, 0);
      }
      if (
        !Number.isFinite(startsAt.getTime()) ||
        startsAt.getTime() <= Date.now()
      )
        throw new Error('Choose a valid future start date and time.');
      const endsAt = new Date(startsAt);
      endsAt.setTime(startsAt.getTime() + parsedDuration * 86400000);

      const payload = {
        title,
        description,
        tradeId,
        skillIds,
        workerCount: data.workerCount,
        ...jobLocationPayloadFields(location),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      };

      if (editId) {
        if (budget && (!Number.isFinite(Number(budget)) || Number(budget) <= 0))
          throw new Error('Enter a positive budget.');
        await apiJson(`/api/v1/requirements/${editId}/draft`, {
          method: 'PUT',
          body: JSON.stringify({
            form: payload,
            expectedVersion: version,
            budget: budget ? Number(budget) : null,
          }),
        });
        setBaseline(snapshot);
        saved.current = true;
        router.replace({
          pathname: '/requirement/[id]',
          params: { id: editId, refresh: String(Date.now()) },
        });
        return;
      }
      const requirementId = await postRequirement(payload);
      saved.current = true;
      if (publishAfterSaving) {
        try {
          await updateRequirementStatus(requirementId, 'OPEN');
          Alert.alert(
            'Requirement posted',
            'Your requirement is now visible to matching workers. You can review quotations from My Jobs.',
            [
              {
                text: 'View requirement',
                onPress: () =>
                  router.replace({
                    pathname: '/requirement/[id]',
                    params: { id: requirementId },
                  }),
              },
            ],
          );
          return;
        } catch (publishError: any) {
          Alert.alert(
            'Draft saved',
            `Your details are saved, but the requirement could not be published. ${publishError?.message ?? 'Please try again from My Jobs.'}`,
            [
              {
                text: 'View my jobs',
                onPress: () => router.replace('/(customer)/requirements'),
              },
            ],
          );
          return;
        }
      }
      Alert.alert(
        'Draft saved',
        'Your job is saved as a draft. It is not visible to workers yet. Review and publish it when you are ready.',
        [
          {
            text: 'View my jobs',
            onPress: () => router.replace('/(customer)/requirements'),
          },
        ],
      );
    } catch (e: any) {
      if (e && e.name === 'ZodError') {
        setFormError(
          e.issues?.[0]?.message || 'Check the required job details.',
        );
      } else {
        setFormError(
          e.message ||
            'Could not save this job. Check your connection and try again.',
        );
      }
    } finally {
      saving.current = false;
      setLoading(false);
    }
  };

  return (
    <Screen branded={false}>
      {
        <Action
          label="Back"
          variant="quiet"
          onPress={() => requestExit(leaveEditor)}
        />
      }
      <PageHeading
        inset={8}
        title={editId ? 'Edit Draft' : 'Create a job'}
        subtitle={
          editId
            ? 'Update the details before publishing.'
            : 'Save a draft, then publish it when you are ready.'
        }
      />
      <GlassCard style={{ padding: 16, gap: 12 }}>
        {isBrowseOnlyProfile && (
          <View
            style={{
              backgroundColor: '#FFFBEB',
              borderColor: '#FFC928',
              borderWidth: 1.5,
              borderRadius: 12,
              padding: 12,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '800', color: '#202326' }}>
              Complete your Hire profile to post a job
            </Text>
            <Action
              label="Complete Profile"
              onPress={() => router.push('/complete-profile')}
            />
          </View>
        )}
        {!!draftError && (
          <Text accessibilityRole="alert" className="text-ink">
            {draftError}
          </Text>
        )}
        {editId && !draftLoaded && (
          <Text className="text-ink">Loading draft…</Text>
        )}
        {!!currentLocation && (
          <Text style={{ fontSize: 11, color: '#202326' }}>
            {currentLocation}
          </Text>
        )}
        {!editId && (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#202326' }}>
              Start with a template
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {QUICK_JOB_TEMPLATES.map((tpl) => (
                <AnimatedPressable
                  key={tpl.key}
                  accessibilityRole="button"
                  accessibilityLabel={`Use template ${tpl.label}`}
                  accessibilityState={{
                    selected: selectedTemplate === tpl.key,
                  }}
                  disabled={catalogueLoading}
                  onPress={() => applyTemplate(tpl)}
                  style={{
                    width: 142,
                    minHeight: 94,
                    backgroundColor:
                      selectedTemplate === tpl.key ? '#FFF4C2' : '#FFFBEB',
                    borderWidth: 1.5,
                    borderColor:
                      selectedTemplate === tpl.key ? '#D99D00' : '#FDE68A',
                    borderRadius: 16,
                    padding: 12,
                    gap: 7,
                    opacity: catalogueLoading ? 0.55 : 1,
                  }}
                >
                  <Ionicons
                    name={
                      tpl.icon as React.ComponentProps<typeof Ionicons>['name']
                    }
                    size={22}
                    color="#202326"
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: '#202326',
                    }}
                  >
                    {tpl.label}
                  </Text>
                </AnimatedPressable>
              ))}
            </ScrollView>
          </View>
        )}
        <Input
          label="Job title"
          accessibilityLabel="Title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Carpentry for kitchen cabinets"
        />
        <View
          style={{
            flexDirection: stackedTradeFields ? 'column' : 'row',
            gap: 10,
            alignItems: 'stretch',
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                marginBottom: 5,
                color: '#475569',
                fontSize: 13,
                fontWeight: '700',
              }}
            >
              Trade required
            </Text>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={
                selectedTrade
                  ? `Trade required: ${selectedTrade.name}`
                  : 'Trade required'
              }
              accessibilityState={{ expanded: tradePickerOpen }}
              onPress={() => setTradePickerOpen(true)}
              style={{
                minHeight: 52,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: '#D1D5DB',
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Ionicons
                name={
                  selectedTrade
                    ? tradeIcon(selectedTrade.name)
                    : 'briefcase-outline'
                }
                size={20}
                color="#202326"
              />
              <Text
                style={{
                  flex: 1,
                  color: selectedTrade ? '#202326' : '#737373',
                  fontSize: 15,
                }}
              >
                {catalogueLoading
                  ? 'Loading trades…'
                  : (selectedTrade?.name ?? 'Choose a trade')}
              </Text>
              <Ionicons name="chevron-down" size={18} color="#64748B" />
            </AnimatedPressable>
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={{
                marginBottom: 5,
                color: '#475569',
                fontSize: 13,
                fontWeight: '700',
              }}
            >
              Workers needed
            </Text>
            <View
              style={{
                minHeight: 52,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: '#D1D5DB',
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 8,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Decrease worker count"
                accessibilityState={{
                  disabled: Number(workerCount) <= MIN_WORKERS,
                }}
                disabled={Number(workerCount) <= MIN_WORKERS}
                onPress={() => adjustWorkerCount(-1)}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#FFF4C2',
                  opacity: Number(workerCount) <= MIN_WORKERS ? 0.45 : 1,
                }}
              >
                <Ionicons name="remove" size={22} color="#202326" />
              </AnimatedPressable>
              <Text
                accessibilityLabel={`Workers needed: ${workerCount}`}
                style={{
                  minWidth: 48,
                  textAlign: 'center',
                  color: '#202326',
                  fontWeight: '800',
                  fontSize: 16,
                }}
              >
                {workerCount}
              </Text>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Increase worker count"
                accessibilityState={{
                  disabled: Number(workerCount) >= MAX_WORKERS,
                }}
                disabled={Number(workerCount) >= MAX_WORKERS}
                onPress={() => adjustWorkerCount(1)}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#FFF4C2',
                  opacity: Number(workerCount) >= MAX_WORKERS ? 0.45 : 1,
                }}
              >
                <Ionicons name="add" size={22} color="#202326" />
              </AnimatedPressable>
            </View>
          </View>
        </View>
        {!!catalogueError && (
          <>
            <Text accessibilityRole="alert" className="text-ink">
              {catalogueError}
            </Text>
            <Action
              label="Retry trades"
              variant="secondary"
              onPress={() => void loadTrades()}
            />
          </>
        )}
        {!!selectedTrade?.skills?.length && (
          <View style={{ gap: 7 }}>
            <Text style={{ fontSize: 12, color: '#202326' }}>Skills</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {selectedTrade.skills.map((skill) => (
                <AnimatedPressable
                  key={skill.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={skill.name}
                  accessibilityState={{
                    checked: skillIds.includes(skill.id),
                  }}
                  onPress={() => toggleSkill(skill.id)}
                  style={{
                    minHeight: 40,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 24,
                    borderWidth: 1,
                    borderColor: 'white',
                    backgroundColor: skillIds.includes(skill.id)
                      ? '#FFCC25'
                      : '#FFFFFF',
                  }}
                >
                  <Text
                    style={{
                      color: '#202326',
                      fontWeight: '600',
                      fontSize: 13,
                    }}
                  >
                    {skill.name}
                    {skillIds.includes(skill.id) ? '  ×' : ''}
                  </Text>
                </AnimatedPressable>
              ))}
            </View>
          </View>
        )}
        {draftLoaded && (
          <JobLocationPicker
            initialValue={location}
            onChange={setLocation}
            compact
          />
        )}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#202326' }}>
            Schedule
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={
              scheduleExpanded ? 'Hide schedule options' : 'Change schedule'
            }
            accessibilityState={{ expanded: scheduleExpanded }}
            onPress={() => setScheduleExpanded((open) => !open)}
            style={{
              minHeight: 64,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: '#F2D36B',
              backgroundColor: '#FFF9E5',
            }}
          >
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#FFC928',
              }}
            >
              <Ionicons name="calendar-outline" size={22} color="#202326" />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text
                style={{ color: '#202326', fontWeight: '800', fontSize: 14 }}
              >
                {scheduleExpanded ? 'Hide schedule options' : 'Change schedule'}
              </Text>
              <Text style={{ color: '#475569', fontSize: 12 }}>
                {scheduleSummary} · {durationDays} day
                {durationDays === '1' ? '' : 's'}
              </Text>
            </View>
            <Ionicons
              name={scheduleExpanded ? 'chevron-up' : 'chevron-forward'}
              size={19}
              color="#475569"
            />
          </AnimatedPressable>
        </View>
        {scheduleExpanded && (
          <>
            <ScheduleCalendar
              value={
                editId
                  ? startDate
                  : dateKey(
                      new Date(
                        new Date().getFullYear(),
                        new Date().getMonth(),
                        new Date().getDate() + (Number(startsInDays) || 0),
                      ),
                    )
              }
              onChange={(date) => {
                if (editId) setStartDate(date);
                else {
                  const today = new Date();
                  const target = new Date(`${date}T12:00:00`);
                  const offset = Math.round(
                    (Date.UTC(
                      target.getFullYear(),
                      target.getMonth(),
                      target.getDate(),
                    ) -
                      Date.UTC(
                        today.getFullYear(),
                        today.getMonth(),
                        today.getDate(),
                      )) /
                      86400000,
                  );
                  setStartsInDays(String(offset));
                  if (offset === 0) {
                    const now = new Date();
                    const [curH, curM] = startTime.split(':').map(Number);
                    const currentSlot = new Date(now);
                    currentSlot.setHours(curH ?? 0, curM ?? 0, 0, 0);
                    if (currentSlot.getTime() <= now.getTime()) {
                      const nextValid = START_TIME_OPTIONS.find((opt) => {
                        const [h, m] = opt.split(':').map(Number);
                        const slot = new Date(now);
                        slot.setHours(h ?? 0, m ?? 0, 0, 0);
                        return slot.getTime() > now.getTime();
                      });
                      if (nextValid) setStartTime(nextValid);
                    }
                  }
                }
              }}
            />
            <Input
              label="Duration (days)"
              accessibilityLabel="Duration in days"
              value={durationDays}
              onChangeText={(value) =>
                setDurationDays(value.replace(/\D/g, '').slice(0, 3))
              }
              keyboardType="number-pad"
            />
            {!editId && (
              <View style={{ gap: 8 }}>
                <Text
                  style={{ color: '#475569', fontSize: 13, fontWeight: '700' }}
                >
                  Preferred start time
                </Text>
                <View
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
                >
                  {START_TIME_OPTIONS.map((time) => {
                    const selectedDate = new Date();
                    selectedDate.setDate(
                      selectedDate.getDate() + (Number(startsInDays) || 0),
                    );
                    const [hours, minutes] = time.split(':').map(Number);
                    selectedDate.setHours(hours ?? 0, minutes ?? 0, 0, 0);
                    const unavailable =
                      selectedDate.getTime() <= new Date().getTime();
                    const selected = startTime === time;
                    return (
                      <AnimatedPressable
                        key={time}
                        accessibilityRole="radio"
                        accessibilityLabel={new Date(
                          `2000-01-01T${time}`,
                        ).toLocaleTimeString('en-IN', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                        accessibilityState={{
                          checked: selected,
                          disabled: unavailable,
                        }}
                        disabled={unavailable}
                        onPress={() => setStartTime(time)}
                        style={{
                          minHeight: 42,
                          minWidth: 72,
                          paddingHorizontal: 12,
                          borderRadius: 14,
                          borderWidth: 1,
                          borderColor: selected ? '#D99D00' : '#E5E7EB',
                          backgroundColor: selected ? '#FFF4C2' : '#FFFFFF',
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: unavailable ? 0.4 : 1,
                        }}
                      >
                        <Text
                          style={{
                            color: '#202326',
                            fontWeight: selected ? '800' : '600',
                          }}
                        >
                          {new Date(`2000-01-01T${time}`).toLocaleTimeString(
                            'en-IN',
                            { hour: 'numeric', minute: '2-digit' },
                          )}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>
              </View>
            )}
            {editId && (
              <Input
                label="Start time"
                accessibilityLabel="Start time"
                value={startTime}
                onChangeText={setStartTime}
                maxLength={5}
              />
            )}
          </>
        )}
        <View style={{ gap: 5 }}>
          <Input
            label="Description"
            accessibilityLabel="Description"
            value={description}
            onChangeText={(value) => {
              setDescription(value.slice(0, 2000));
              setFormError('');
            }}
            placeholder="Describe the work, materials, and any important details"
            multiline
            numberOfLines={4}
            maxLength={2000}
            style={{ minHeight: 90 }}
          />
          <Text
            accessibilityLiveRegion="polite"
            style={{ textAlign: 'right', color: '#64748B', fontSize: 12 }}
          >
            {description.length}/2000
          </Text>
        </View>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={
            optionalDetailsExpanded
              ? 'Hide optional job details'
              : 'Add optional job details'
          }
          accessibilityState={{ expanded: optionalDetailsExpanded }}
          onPress={() => setOptionalDetailsExpanded((open) => !open)}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={{ color: '#202326', fontWeight: '800' }}>
            {optionalDetailsExpanded
              ? 'Hide optional details'
              : 'More details (optional)'}
          </Text>
        </AnimatedPressable>
        {optionalDetailsExpanded && (
          <>
            {editId && (
              <Input
                label="Budget (optional)"
                accessibilityLabel="Budget"
                value={budget}
                onChangeText={setBudget}
                keyboardType="decimal-pad"
              />
            )}
            <View style={{ gap: 6 }}>
              <Text
                style={{ fontSize: 13, fontWeight: '700', color: '#202326' }}
              >
                Site details for workers
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SITE_CONDITIONS.map((cond) => {
                  const included = description.includes(cond);
                  return (
                    <AnimatedPressable
                      key={cond}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: included }}
                      onPress={() => {
                        setDescription((prev) => {
                          const clean = prev.trim();
                          if (clean.includes(cond)) {
                            return clean
                              .split('\n')
                              .filter((line) => line.trim() !== `• ${cond}`)
                              .join('\n')
                              .trim();
                          }
                          return clean ? `${clean}\n• ${cond}` : `• ${cond}`;
                        });
                      }}
                      style={{
                        paddingHorizontal: 11,
                        paddingVertical: 8,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderColor: included ? '#16A34A' : '#D1D5DB',
                        backgroundColor: included ? '#ECFDF5' : '#FFFFFF',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: '700',
                          color: included ? '#065F46' : '#202326',
                        }}
                      >
                        {included ? '✓ ' : '+ '}
                        {cond}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </View>
            </View>
            {features.voiceUxEnabled && (
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={t('voiceNoteRecord', 'Add Voice Job Note')}
                onPress={() => {
                  setDescription((prev) => {
                    const tag = `[VOICE_NOTE] ${t('voiceNoteAttached', 'Voice description attached')}`;
                    if (prev.includes('[VOICE_NOTE]')) return prev;
                    return prev.trim() ? `${prev.trim()}\n${tag}` : tag;
                  });
                }}
                style={{
                  minHeight: 56,
                  borderRadius: 14,
                  backgroundColor: '#FFFBEB',
                  borderWidth: 1.5,
                  borderColor: '#F59E0B',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 14,
                }}
              >
                <Text
                  style={{ fontSize: 14, fontWeight: '800', color: '#202326' }}
                >
                  🎙️ {t('voiceNoteRecord', 'Add Voice Job Note')}
                </Text>
              </AnimatedPressable>
            )}
          </>
        )}
        {!!formError && (
          <View
            accessibilityRole="alert"
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              backgroundColor: '#FEF2F2',
              borderWidth: 1,
              borderColor: '#FECACA',
            }}
          >
            <Ionicons name="alert-circle-outline" size={18} color="#B42318" />
            <Text
              style={{
                flex: 1,
                color: '#991B1B',
                fontSize: 13.5,
                fontWeight: '700',
              }}
            >
              {formError}
            </Text>
          </View>
        )}
        <Action
          label={editId ? 'Save changes' : 'Post requirement to workers'}
          disabled={!draftLoaded || !!draftError}
          loading={loading}
          onPress={() => void handleSubmit(!editId)}
        />
        {!editId && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Save draft"
            disabled={!draftLoaded || !!draftError || loading}
            onPress={() => void handleSubmit(false)}
            style={{
              alignItems: 'center',
              paddingVertical: 12,
              opacity: loading ? 0.6 : 1,
            }}
          >
            <Text style={{ color: '#374151', fontWeight: '700' }}>
              Save draft
            </Text>
          </AnimatedPressable>
        )}
      </GlassCard>
      <TradePickerSheet
        visible={tradePickerOpen}
        trades={trades}
        selectedId={tradeId}
        loading={catalogueLoading}
        error={catalogueError}
        onClose={() => setTradePickerOpen(false)}
        onRetry={() => void loadTrades()}
        onSelect={(trade) => {
          setTradeId(trade.id);
          setSkillIds([]);
          setSelectedTemplate(null);
          setFormError('');
          setTradePickerOpen(false);
        }}
      />
    </Screen>
  );
}
