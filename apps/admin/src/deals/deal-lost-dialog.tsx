import { DEAL_COMMENT_MAX, DEAL_LOST_REASONS, type DealLose } from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useState } from 'react';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';

/** What the dialog gives back: the reason, and a comment when one is typed. */
export interface LostChoice {
  reason: DealLose['reason'];
  comment?: string | undefined;
}

const NO_REASON = '';

/**
 * Why a deal is lost (the card of a deal; the card of a lead when its last lead is cancelled,
 * section 8.5). The reason is required, «Другое» also needs a comment. `noComment` — the customer's
 * data were erased, so no comment and no «Другое»; `confirmPaid` — the deal has money on it, and
 * the tick says the manager knows.
 */
export function DealLostDialog({
  title,
  hint,
  submit,
  noComment = false,
  confirmPaid = false,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  title: string;
  hint?: string | undefined;
  submit: string;
  noComment?: boolean | undefined;
  confirmPaid?: boolean | undefined;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (choice: LostChoice) => void;
}) {
  const { t, common } = useDealsTranslation();
  const [reason, setReason] = useState<DealLose['reason'] | typeof NO_REASON>(NO_REASON);
  const [comment, setComment] = useState('');
  const [ticked, setTicked] = useState(false);
  const reasons = DEAL_LOST_REASONS.filter((value) => !noComment || value !== 'other');
  const text = comment.trim();
  const ready =
    reason !== NO_REASON && (reason !== 'other' || text !== '') && (!confirmPaid || ticked);

  return (
    <Modal opened onClose={onClose} title={title} closeOnClickOutside={false}>
      <Stack
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          // A dialog is a portal, but the events of React still bubble to a form around it: the
          // card of a lead sends its own form otherwise.
          event.stopPropagation();
          if (reason === NO_REASON || !ready) return;
          onSubmit({ reason, ...(noComment || text === '' ? {} : { comment: text }) });
        }}
      >
        {hint !== undefined && <Text size="sm">{hint}</Text>}
        <NativeSelect
          label={t('drawer.lost.reason')}
          required
          data={[
            { value: NO_REASON, label: t('drawer.lost.choose') },
            ...reasons.map((value) => ({ value, label: t(`lostReasons.${value}`) })),
          ]}
          value={reason}
          onChange={(event) =>
            setReason(
              DEAL_LOST_REASONS.find((value) => value === event.currentTarget.value) ?? NO_REASON,
            )
          }
        />
        {!noComment && (
          <Textarea
            label={t('drawer.lost.comment')}
            description={reason === 'other' ? t('drawer.lost.commentRequired') : undefined}
            rows={2}
            maxLength={DEAL_COMMENT_MAX}
            value={comment}
            onChange={(event) => setComment(event.currentTarget.value)}
          />
        )}
        {confirmPaid && (
          <Checkbox
            label={t('drawer.lost.paid')}
            checked={ticked}
            onChange={(event) => setTicked(event.currentTarget.checked)}
          />
        )}
        {error !== null && error !== undefined && (
          <Alert color="red" role="alert">
            {dealErrorMessage(error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('drawer.lost.cancel')}
          </Button>
          <Button type="submit" disabled={!ready} loading={pending}>
            {submit}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
