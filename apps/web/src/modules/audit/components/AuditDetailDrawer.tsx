import { Drawer } from '@heroui/react';
import { X } from 'lucide-react';

import { useTranslation } from '@/shared/hooks/useTranslation';

import type {
  ActivityItem,
  AuditLogItem,
  DetailItem,
  LoginHistoryItem,
  SystemEventItem,
} from '../types';
import { ActionBadge, KindBadge, SeverityBadge, StatusBadge } from './AuditBadges';

interface AuditDetailDrawerProps {
  item: DetailItem | null;
  onClose: () => void;
}

function Field({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="border-b border-border py-2">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className={`mt-1 break-words text-sm text-text-primary ${mono ? 'font-mono' : ''}`}>
        {value ?? '—'}
      </dd>
    </div>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="py-2">
      <p className="text-xs text-text-secondary">{label}</p>
      <pre className="mt-1 max-h-52 overflow-auto rounded-lg border border-border bg-canvas p-3 font-mono text-xs text-text-primary">
        {JSON.stringify(value ?? null, null, 2)}
      </pre>
    </div>
  );
}

function AuditFields({ item }: { item: AuditLogItem }) {
  const { t, locale } = useTranslation();
  return (
    <>
      <Field
        label={t('audit.detail.timestamp')}
        value={new Date(item.createdAt).toLocaleString(locale)}
      />
      <Field label={t('audit.detail.action')} value={<ActionBadge action={item.action} />} />
      <Field label={t('audit.detail.entity')} value={item.entityType} />
      <Field label={t('audit.detail.entityId')} value={item.entityId} mono />
      <Field label={t('audit.detail.resource')} value={item.resource} mono />
      <Field label={t('audit.detail.user')} value={item.userId} mono />
      <Field label={t('audit.detail.ip')} value={item.ipAddress} mono />
      <Field label={t('audit.detail.userAgent')} value={item.userAgent} />
      <JsonBlock label={t('audit.detail.before')} value={item.before} />
      <JsonBlock label={t('audit.detail.after')} value={item.after} />
    </>
  );
}

function LoginFields({ item }: { item: LoginHistoryItem }) {
  const { t, locale } = useTranslation();
  return (
    <>
      <Field
        label={t('audit.detail.timestamp')}
        value={new Date(item.createdAt).toLocaleString(locale)}
      />
      <Field label={t('audit.detail.email')} value={item.email} />
      <Field label={t('audit.detail.status')} value={<StatusBadge status={item.status} />} />
      <Field label={t('audit.detail.reason')} value={item.failureReason} mono />
      <Field label={t('audit.detail.user')} value={item.userId} mono />
      <Field label={t('audit.detail.ip')} value={item.ipAddress} mono />
      <Field label={t('audit.detail.userAgent')} value={item.userAgent} />
    </>
  );
}

function EventFields({ item }: { item: SystemEventItem }) {
  const { t, locale } = useTranslation();
  return (
    <>
      <Field
        label={t('audit.detail.timestamp')}
        value={new Date(item.createdAt).toLocaleString(locale)}
      />
      <Field
        label={t('audit.detail.severity')}
        value={<SeverityBadge severity={item.severity} />}
      />
      <Field label={t('audit.detail.source')} value={item.source} mono />
      <Field label={t('audit.detail.type')} value={item.type} mono />
      <Field label={t('audit.detail.message')} value={item.message} />
      <JsonBlock label={t('audit.detail.metadata')} value={item.metadata} />
    </>
  );
}

function ActivityFields({ item }: { item: ActivityItem }) {
  const { t, locale } = useTranslation();
  return (
    <>
      <Field
        label={t('audit.detail.timestamp')}
        value={new Date(item.createdAt).toLocaleString(locale)}
      />
      <Field label={t('audit.table.kind')} value={<KindBadge kind={item.kind} />} />
      <Field label={t('audit.detail.type')} value={item.type} mono />
      <Field label={t('audit.detail.description')} value={item.description} />
      <Field label={t('audit.detail.actor')} value={item.actor} mono />
      <Field
        label={t('audit.detail.severity')}
        value={item.severity ? <SeverityBadge severity={item.severity} /> : null}
      />
      <JsonBlock label={t('audit.detail.metadata')} value={item.metadata} />
    </>
  );
}

function DrawerFields({ item }: { item: DetailItem }) {
  if ('entityType' in item) return <AuditFields item={item} />;
  if ('status' in item && 'email' in item) return <LoginFields item={item} />;
  if ('severity' in item && 'message' in item) return <EventFields item={item} />;
  return <ActivityFields item={item} />;
}

export function AuditDetailDrawer({ item, onClose }: AuditDetailDrawerProps) {
  const { t } = useTranslation();

  return (
    <Drawer.Root
      isOpen={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Backdrop className="bg-black/60">
        <Drawer.Content placement="right">
          <Drawer.Dialog
            aria-label={t('audit.detail.title')}
            className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[520px]"
          >
            <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
              <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                {t('audit.detail.title')}
              </Drawer.Heading>
              <Drawer.CloseTrigger
                aria-label={t('common.close')}
                className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              >
                <X size={18} aria-hidden="true" />
              </Drawer.CloseTrigger>
            </Drawer.Header>
            <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-4 text-sm text-text-secondary">
              {item && (
                <dl>
                  <DrawerFields item={item} />
                </dl>
              )}
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer.Root>
  );
}
