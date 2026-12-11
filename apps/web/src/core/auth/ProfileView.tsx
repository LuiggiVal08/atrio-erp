import { useForm } from '@tanstack/react-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  User,
  Camera,
  Mail,
  Globe,
  Building2,
  Shield,
  Phone,
  LockKeyhole,
  Briefcase,
  ShieldCheck,
  LogOut,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { Skeleton } from '@/core/components/Skeleton';
import { Tabs } from '@/core/components/Tabs';
import { refQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import { toastService } from '@/core/services/toast-service';
import {
  applyServerErrors,
  clearServerErrors,
  extractServerMessage,
  resolveServerErrorMessage,
  FormInput,
  FormSelect,
  type AnyReactForm,
} from '@/shared/form';
import { employeeDisplayName, useEmployees } from '@/shared/hooks/useEmployees';
import { useTranslation } from '@/shared/hooks/useTranslation';
import api from '@/shared/lib/api/client';
import { Avatar } from '@/shared/ui/Avatar';
import {
  passwordChangeSchema,
  profileInfoSchema,
  securityQuestionsSchema,
  verifyPasswordSchema,
  type ProfileInfoValues,
  type SecurityQuestionsValues,
  type VerifyPasswordValues,
} from '@/shared/validation/profile';

import { useAuthStore } from './store';

type TabKey = 'profile' | 'security';

const TABS: TabKey[] = ['profile', 'security'];

const SECURITY_QUESTIONS = [
  '¿Cuál fue el nombre de tu primera mascota?',
  '¿Cuál fue tu primera escuela?',
  '¿Cuál es el nombre de tu ciudad de nacimiento?',
  '¿Cuál es el segundo nombre de tu madre?',
  '¿Cuál fue el modelo de tu primer vehículo?',
  '¿Cuál fue el nombre de tu mejor amigo de infancia?',
];

const securityQuestionOptions = SECURITY_QUESTIONS.map((question) => ({
  value: question,
  label: question,
}));

const defaultSecurityAnswers: SecurityQuestionsValues['answers'] = [
  { position: 1, question: '', answer: '' },
  { position: 2, question: '', answer: '' },
  { position: 3, question: '', answer: '' },
];

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

interface ProfileResponse {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  locale: string;
  imageUrl: string | null;
  tenantId: string;
  employeeId: string | null;
}

interface ConfiguredQuestion {
  position: number;
  question: string;
}

export function ProfileView() {
  const { t } = useTranslation();
  const { user, setUser } = useAuthStore();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  const [securityUnlocked, setSecurityUnlocked] = useState(false);
  const [verifiedPassword, setVerifiedPassword] = useState('');

  const tab: TabKey = searchParams.get('tab') === 'security' ? 'security' : 'profile';
  const setTab = (next: TabKey) => {
    if (next !== 'security') {
      setSecurityUnlocked(false);
      setVerifiedPassword('');
      setShowAnswers(false);
    }
    const params = new URLSearchParams(searchParams);
    if (next === 'profile') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const profileQuery = useQuery<ProfileResponse>({
    ...txQueryOptions(),
    queryKey: ['user', 'me'],
    queryFn: async () => (await api.get('/users/me')).data,
  });
  const securityQuery = useQuery<{ questions: ConfiguredQuestion[] }>({
    ...refQueryOptions(),
    queryKey: ['user', 'me', 'security-questions'],
    queryFn: async () => (await api.get('/users/me/security-questions')).data,
  });
  const employeesQuery = useEmployees();
  const employees = employeesQuery.data ?? [];
  const configuredQuestions = useMemo(
    () => securityQuery.data?.questions ?? [],
    [securityQuery.data],
  );

  const profileInitialValues = useMemo<ProfileInfoValues>(
    () => ({
      name: profileQuery.data?.name ?? user?.name ?? '',
      locale: profileQuery.data?.locale ?? user?.locale ?? 'es',
      phone: profileQuery.data?.phone ?? user?.phone ?? '',
      employeeId: profileQuery.data?.employeeId ?? null,
    }),
    [
      profileQuery.data?.name,
      profileQuery.data?.locale,
      profileQuery.data?.phone,
      profileQuery.data?.employeeId,
      user?.name,
      user?.locale,
      user?.phone,
    ],
  );

  const securityInitialValues = useMemo<SecurityQuestionsValues>(
    () => ({
      currentPassword: verifiedPassword,
      answers: defaultSecurityAnswers.map((item) => {
        const match = configuredQuestions.find((entry) => entry.position === item.position);
        return { ...item, question: match?.question ?? '', answer: '' };
      }),
    }),
    [configuredQuestions, verifiedPassword],
  );

  const reportError = (form: AnyReactForm, error: unknown, fallback: string) => {
    const result = applyServerErrors(form, error);
    toastService.error(t('common.error'), resolveServerErrorMessage(result, fallback) || fallback);
  };

  const profileForm = useForm({
    defaultValues: profileInitialValues,
    validators: { onSubmit: profileInfoSchema },
    onSubmit: async ({ value }) => {
      try {
        const res = await api.patch('/users/me', {
          name: value.name.trim(),
          locale: value.locale,
          phone: value.phone.trim() || undefined,
          employeeId: value.employeeId || null,
        });
        setUser({ name: res.data.name, locale: res.data.locale, phone: res.data.phone });
        clearServerErrors(profileForm);
        profileForm.reset({
          name: res.data.name ?? value.name.trim(),
          locale: res.data.locale ?? value.locale,
          phone: res.data.phone ?? '',
          employeeId: value.employeeId,
        });
        await queryClient.invalidateQueries({ queryKey: ['user', 'me'], exact: true });
        toastService.success(t('profile.saved'));
      } catch (error) {
        reportError(profileForm, error, t('profile.saveFailed'));
      }
    },
  });

  const passwordForm = useForm({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
    validators: { onSubmit: passwordChangeSchema },
    onSubmit: async ({ value }) => {
      try {
        await api.patch('/users/me/password', {
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
        });
        clearServerErrors(passwordForm);
        passwordForm.reset();
        toastService.success(t('profile.security.passwordUpdated'));
      } catch (error) {
        reportError(passwordForm, error, t('profile.security.passwordFailed'));
      }
    },
  });

  const verifyForm = useForm({
    defaultValues: { password: '' } satisfies VerifyPasswordValues,
    validators: { onSubmit: verifyPasswordSchema },
    onSubmit: async ({ value }) => {
      try {
        await api.post('/users/me/verify-password', { password: value.password });
        clearServerErrors(verifyForm);
        setVerifiedPassword(value.password);
        setSecurityUnlocked(true);
        verifyForm.reset();
      } catch (error) {
        reportError(verifyForm, error, t('profile.security.verifyFailed'));
      }
    },
  });

  const securityForm = useForm({
    defaultValues: securityInitialValues,
    validators: { onSubmit: securityQuestionsSchema },
    onSubmit: async ({ value }) => {
      try {
        await api.put('/users/me/security-questions', {
          currentPassword: value.currentPassword,
          answers: value.answers,
        });
        clearServerErrors(securityForm);
        securityForm.reset({
          currentPassword: value.currentPassword,
          answers: value.answers.map((entry) => ({ ...entry, answer: '' })),
        });
        await queryClient.invalidateQueries({ queryKey: ['user', 'me', 'security-questions'] });
        setVerifiedPassword('');
        setSecurityUnlocked(false);
        setShowAnswers(false);
        toastService.success(t('profile.security.questionsUpdated'));
      } catch (error) {
        reportError(securityForm, error, t('profile.security.questionsFailed'));
      }
    },
  });

  useEffect(() => {
    profileForm.reset(profileInitialValues);
  }, [profileForm, profileInitialValues]);

  useEffect(() => {
    securityForm.reset(securityInitialValues);
  }, [securityForm, securityInitialValues]);

  const displayUrl = previewUrl ?? user?.imageUrl ?? profileQuery.data?.imageUrl ?? null;

  const handleFileSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!PHOTO_MIME_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES) {
      toastService.error(t('common.error'), t('profile.photo.invalidFile'));
      return;
    }

    const reader = new FileReader();
    reader.onload = (loadEvent) => setPreviewUrl(loadEvent.target?.result as string);
    reader.readAsDataURL(file);

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await api.post('/users/me/photo', formData);
      setUser({ imageUrl: res.data.imageUrl });
      await queryClient.invalidateQueries({ queryKey: ['user', 'me'], exact: true });
      toastService.success(t('profile.photo.updated'));
    } catch (error) {
      toastService.error(
        t('common.error'),
        extractServerMessage(error, t('profile.photo.updateFailed')),
      );
    } finally {
      setPreviewUrl(null);
      setUploading(false);
    }
  };

  const handleDeletePhoto = async () => {
    try {
      await api.delete('/users/me/photo');
      setUser({ imageUrl: null });
      await queryClient.invalidateQueries({ queryKey: ['user', 'me'], exact: true });
      toastService.success(t('profile.photo.removed'));
    } catch (error) {
      toastService.error(
        t('common.error'),
        extractServerMessage(error, t('profile.photo.updateFailed')),
      );
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('sidebar.profile.label')}</h1>
        <button
          type="button"
          onClick={() => {
            useAuthStore.getState().logout();
            window.location.href = '/login';
          }}
          className="flex items-center gap-1.5 rounded-lg border border-border min-h-10 px-5 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
          title={t('profile.logoutHint')}
        >
          <LogOut size={14} />
          {t('auth.logout')}
        </button>
      </div>

      <Tabs
        items={TABS.map((key) => ({
          id: key,
          label: key === 'profile' ? t('profile.tabInfo') : t('profile.tabSecurity'),
        }))}
        value={tab}
        onValueChange={setTab}
        ariaLabel={t('profile.tabsAria')}
        ariaControls="profile-tabpanel"
        idPrefix="profile-tab"
        className="px-6"
      />

      <div
        id="profile-tabpanel"
        role="tabpanel"
        aria-labelledby={`profile-tab-${tab}`}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto p-6"
      >
        <div className="mx-auto max-w-2xl space-y-6">
          {profileQuery.isPending ? (
            <>
              <Skeleton variant="rect" height={168} />
              <Skeleton variant="rect" height={320} />
            </>
          ) : profileQuery.isError ? (
            <div className="rounded-xl border border-border bg-surface p-6">
              <ReadErrorAlert
                error={profileQuery.error}
                onRetry={() => void profileQuery.refetch()}
                retrying={profileQuery.isFetching}
              />
            </div>
          ) : tab === 'profile' ? (
            <>
              <SectionCard
                icon={Camera}
                title={t('profile.photo.title')}
                description={t('profile.photo.description')}
              >
                <div className="flex flex-col items-center gap-3">
                  <div className="group relative">
                    <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-accent/10 text-accent ring-4 ring-accent/20">
                      {displayUrl ? (
                        <img
                          src={displayUrl}
                          alt={user?.name ?? ''}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Avatar
                          name={user?.name || user?.email || 'user'}
                          size={112}
                          alt={user?.name ?? 'Profile'}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={t('profile.photo.title')}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-canvas bg-accent text-on-accent shadow-md transition-colors hover:bg-accent-hover disabled:opacity-50"
                    >
                      <Camera size={14} />
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={PHOTO_MIME_TYPES.join(',')}
                      className="hidden"
                      onChange={(event) => void handleFileSelect(event)}
                    />
                  </div>
                  {uploading && (
                    <span className="text-xs text-text-secondary">
                      {t('profile.photo.uploading')}
                    </span>
                  )}
                  {displayUrl && !uploading && (
                    <button
                      type="button"
                      onClick={() => void handleDeletePhoto()}
                      className="text-xs text-text-secondary underline transition-colors hover:text-error"
                    >
                      {t('profile.photo.remove')}
                    </button>
                  )}
                </div>
              </SectionCard>

              {employeesQuery.isError && (
                <ReadErrorAlert
                  error={employeesQuery.error}
                  onRetry={() => void employeesQuery.refetch()}
                  retrying={employeesQuery.isFetching}
                />
              )}

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void profileForm.handleSubmit();
                }}
              >
                <SectionCard
                  icon={User}
                  title={t('profile.info.title')}
                  description={t('profile.info.description')}
                  footer={
                    <profileForm.Subscribe
                      selector={(state) => ({
                        submitting: state.isSubmitting,
                        name: state.values.name,
                      })}
                    >
                      {({ submitting, name }) => (
                        <button
                          type="submit"
                          disabled={submitting || !name.trim()}
                          className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                        >
                          {submitting ? t('common.loading') : t('common.save')}
                        </button>
                      )}
                    </profileForm.Subscribe>
                  }
                >
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <User size={13} />
                        {t('auth.name')}
                      </div>
                      <FormInput
                        form={profileForm}
                        name="name"
                        ariaLabel={t('auth.name')}
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <Mail size={13} />
                        {t('auth.email')}
                      </label>
                      <p className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-muted">
                        {user?.email ?? profileQuery.data?.email ?? '-'}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <Globe size={13} />
                        {t('auth.locale')}
                      </div>
                      <FormSelect
                        form={profileForm}
                        name="locale"
                        ariaLabel={t('auth.locale')}
                        options={[
                          { value: 'es', label: 'Español' },
                          { value: 'en', label: 'English' },
                        ]}
                      />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <Phone size={13} />
                        {t('profile.info.phone')}
                      </div>
                      <FormInput
                        form={profileForm}
                        name="phone"
                        type="tel"
                        ariaLabel={t('profile.info.phone')}
                        placeholder={t('profile.info.phonePlaceholder')}
                      />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <Briefcase size={13} />
                        {t('profile.info.employee')}
                      </div>
                      <FormSelect
                        form={profileForm}
                        name="employeeId"
                        ariaLabel={t('profile.info.employee')}
                        placeholder={t('profile.info.noEmployee')}
                        options={employees.map((item) => ({
                          value: item.id,
                          label: item.position
                            ? `${employeeDisplayName(item)} — ${item.position}`
                            : employeeDisplayName(item),
                        }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <Shield size={13} />
                        {t('profile.info.id')}
                      </label>
                      <p className="truncate rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-mono text-text-muted">
                        {user?.id ?? '-'}
                      </p>
                    </div>
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <Building2 size={13} />
                        {t('profile.info.tenant')}
                      </label>
                      <p className="truncate rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-mono text-text-muted">
                        {user?.tenantId ?? '-'}
                      </p>
                    </div>
                  </div>
                </SectionCard>
              </form>
            </>
          ) : (
            <>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void passwordForm.handleSubmit();
                }}
              >
                <SectionCard
                  icon={LockKeyhole}
                  title={t('profile.security.passwordTitle')}
                  description={t('profile.security.passwordDescription')}
                  footer={
                    <passwordForm.Subscribe
                      selector={(state) => ({
                        submitting: state.isSubmitting,
                        current: state.values.currentPassword,
                        next: state.values.newPassword,
                        confirm: state.values.confirmPassword,
                      })}
                    >
                      {({ submitting, current, next, confirm }) => (
                        <button
                          type="submit"
                          disabled={submitting || !current || !next || !confirm}
                          className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                        >
                          {submitting ? t('common.loading') : t('profile.security.updatePassword')}
                        </button>
                      )}
                    </passwordForm.Subscribe>
                  }
                >
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <FormInput
                      form={passwordForm}
                      name="currentPassword"
                      type="password"
                      ariaLabel={t('profile.security.currentPassword')}
                      placeholder={t('profile.security.currentPassword')}
                      autoComplete="current-password"
                      required
                    />
                    <FormInput
                      form={passwordForm}
                      name="newPassword"
                      type="password"
                      ariaLabel={t('profile.security.newPassword')}
                      placeholder={t('profile.security.newPassword')}
                      autoComplete="new-password"
                      required
                    />
                    <FormInput
                      form={passwordForm}
                      name="confirmPassword"
                      type="password"
                      ariaLabel={t('profile.security.confirmPassword')}
                      placeholder={t('profile.security.confirmPassword')}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </SectionCard>
              </form>

              {securityQuery.isError && (
                <ReadErrorAlert
                  error={securityQuery.error}
                  onRetry={() => void securityQuery.refetch()}
                  retrying={securityQuery.isFetching}
                />
              )}

              {!securityUnlocked ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void verifyForm.handleSubmit();
                  }}
                >
                  <SectionCard
                    icon={ShieldCheck}
                    title={t('profile.security.verifyTitle')}
                    description={t('profile.security.verifyDescription')}
                    footer={
                      <verifyForm.Subscribe
                        selector={(state) => ({
                          submitting: state.isSubmitting,
                          password: state.values.password,
                        })}
                      >
                        {({ submitting, password }) => (
                          <button
                            type="submit"
                            disabled={submitting || !password}
                            className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                          >
                            {submitting
                              ? t('profile.security.verifying')
                              : t('profile.security.verifyAction')}
                          </button>
                        )}
                      </verifyForm.Subscribe>
                    }
                  >
                    <div className="max-w-sm">
                      <div className="mb-1.5 text-xs font-medium text-text-secondary">
                        {t('profile.security.verifyPassword')}
                      </div>
                      <FormInput
                        form={verifyForm}
                        name="password"
                        type="password"
                        ariaLabel={t('profile.security.verifyPassword')}
                        placeholder={t('profile.security.verifyPassword')}
                        autoComplete="current-password"
                        required
                      />
                    </div>
                  </SectionCard>
                </form>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void securityForm.handleSubmit();
                  }}
                >
                  <SectionCard
                    icon={ShieldCheck}
                    title={t('profile.security.questionsTitle')}
                    description={t('profile.security.questionsDescription')}
                    footer={
                      <securityForm.Subscribe selector={(state) => state.isSubmitting}>
                        {(submitting) => (
                          <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                          >
                            {submitting ? t('common.loading') : t('profile.security.saveQuestions')}
                          </button>
                        )}
                      </securityForm.Subscribe>
                    }
                  >
                    <div className="mb-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <span className="text-xs text-text-secondary">
                          {t('profile.security.verifiedHint')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setVerifiedPassword('');
                            setSecurityUnlocked(false);
                            setShowAnswers(false);
                          }}
                          className="text-xs font-semibold text-accent hover:underline"
                        >
                          {t('profile.security.changePassword')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAnswers((current) => !current)}
                          className="text-xs font-semibold text-accent hover:underline"
                        >
                          {showAnswers
                            ? t('profile.security.hideAnswers')
                            : t('profile.security.showAnswers')}
                        </button>
                      </div>
                      {configuredQuestions.length === 3 && (
                        <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
                          {t('profile.security.configured')}
                        </span>
                      )}
                    </div>
                    <div className="space-y-4">
                      {defaultSecurityAnswers.map((item, index) => (
                        <div key={item.position} className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <FormSelect
                            form={securityForm}
                            name={`answers[${index}].question`}
                            ariaLabel={`${t('profile.security.questionLabel')} ${item.position}`}
                            placeholder={t('profile.security.selectQuestion')}
                            options={securityQuestionOptions}
                          />
                          <FormInput
                            form={securityForm}
                            name={`answers[${index}].answer`}
                            type={showAnswers ? 'text' : 'password'}
                            ariaLabel={`${t('profile.security.answerLabel')} ${item.position}`}
                            placeholder={t('profile.security.answerPlaceholder')}
                            autoComplete="off"
                          />
                        </div>
                      ))}
                    </div>
                  </SectionCard>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionCard({
  icon: Icon,
  title,
  description,
  children,
  footer,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-6">
      <div className="mb-5 flex items-start gap-3">
        <Icon size={18} className="mt-0.5 shrink-0 text-accent" />
        <div>
          <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-text-secondary">{description}</p>}
        </div>
      </div>
      {children}
      {footer && (
        <div className="mt-5 flex items-center gap-3 border-t border-border pt-4">{footer}</div>
      )}
    </section>
  );
}
