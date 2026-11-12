import {
  DEAL_OPEN_STAGES,
  DEAL_STAGES,
  type DealCard,
  DealErrorCode,
  type DealReopen,
  type DealUpdate,
  DealUpdateSchema,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { useConversation } from '../conversations/use-conversations.js';
import {
  bookedWithoutBooking,
  hasMoney,
  paidLeadBecomes,
  reopenStageOf,
  type SettableStage,
} from './deal-card.js';
import { DealLostDialog } from './deal-lost-dialog.js';
import { STAGE_COLOR } from './deal-text.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useLoseDeal, useReopenDeal, useUpdateDeal } from './use-deal.js';
import { useAssignees } from './use-deals.js';

const isDate = (value: string): boolean =>
  DealUpdateSchema.safeParse({ paymentDueOn: value }).success;

/** The date payment is due: required at «Бронь» in the panel (section 8.4). */
function DueDateInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useDealsTranslation();
  return (
    <TextInput
      type="date"
      required
      label={t('drawer.stageDialog.dueDate')}
      value={value}
      error={value === '' || isDate(value) ? undefined : t('drawer.details.invalid.paymentDueOn')}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

/**
 * Asked before a stage is set when it needs more: the date payment is due at «Бронь», and what
 * happens to the payment of the main lead (the first table of 5.6 puts it on or takes it off
 * without asking). A click beside it closes it unless a date is being typed.
 */
function StageDialog({
  card,
  stage,
  onClose,
}: {
  card: DealCard;
  stage: SettableStage;
  onClose: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const [due, setDue] = useState(card.paymentDueOn ?? '');
  const needsDue = stage === 'booked';
  const becomes = paidLeadBecomes(card, stage);
  const body: DealUpdate = { stage, ...(needsDue ? { paymentDueOn: due } : {}) };
  return (
    <Modal
      opened
      onClose={onClose}
      title={t('drawer.stageDialog.title', { stage: t(`stages.${stage}`) })}
      closeOnClickOutside={!needsDue}
    >
      <Stack>
        {becomes !== undefined && (
          <Alert color="orange">
            {becomes === 'paid'
              ? t(
                  stage === 'returned'
                    ? 'drawer.stageDialog.paidOnClosingWarning'
                    : 'drawer.stageDialog.paidOnWarning',
                )
              : t('drawer.stageDialog.paidWarning', {
                  status: common(`leads.statuses.${becomes}`),
                })}
          </Alert>
        )}
        {needsDue && <DueDateInput value={due} onChange={setDue} />}
        {update.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(update.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('drawer.stageDialog.cancel')}
          </Button>
          <Button
            disabled={!DealUpdateSchema.safeParse(body).success}
            loading={update.isPending}
            onClick={() => update.mutate(body, { onSuccess: onClose })}
          >
            {t('drawer.stageDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** «Вернуть в работу»: an open stage; at «Бронь» the date payment is due too. */
function ReopenDialog({ card, onClose }: { card: DealCard; onClose: () => void }) {
  const { t, common } = useDealsTranslation();
  const reopen = useReopenDeal(card.id);
  const [stage, setStage] = useState<DealReopen['stage']>(reopenStageOf(card));
  const [due, setDue] = useState(card.paymentDueOn ?? '');
  const needsDue = stage === 'booked';
  const marksPaid = paidLeadBecomes(card, stage) === 'paid';
  return (
    <Modal opened onClose={onClose} title={t('drawer.reopen.title')} closeOnClickOutside={false}>
      <Stack>
        <NativeSelect
          label={t('drawer.reopen.stage')}
          data={DEAL_OPEN_STAGES.map((value) => ({ value, label: t(`stages.${value}`) }))}
          value={stage}
          onChange={(event) =>
            setStage(DEAL_OPEN_STAGES.find((value) => value === event.currentTarget.value) ?? stage)
          }
        />
        {marksPaid && <Alert color="orange">{t('drawer.stageDialog.paidOnWarning')}</Alert>}
        {needsDue && <DueDateInput value={due} onChange={setDue} />}
        {reopen.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(reopen.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('drawer.reopen.cancel')}
          </Button>
          <Button
            disabled={needsDue && !isDate(due)}
            loading={reopen.isPending}
            onClick={() =>
              reopen.mutate(
                { stage, ...(needsDue ? { paymentDueOn: due } : {}) },
                { onSuccess: onClose },
              )
            }
          >
            {t('drawer.reopen.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** The stage of an open deal, «Проиграна»; of a closed one, «Вернуть в работу». */
function StageControl({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const lose = useLoseDeal(card.id);
  const [asked, setAsked] = useState<SettableStage>();
  const [losing, setLosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const erased = card.customer.erasedAt !== null;
  // The server may know of money the card was read without: it then asks the same tick.
  const needsTick =
    hasMoney(card) || isApiRequestError(lose.error, DealErrorCode.paidConfirmRequired);

  const choose = (stage: SettableStage) => {
    if (stage === 'booked' || paidLeadBecomes(card, stage) !== undefined) setAsked(stage);
    else update.mutate({ stage });
  };

  if (card.stage === 'returned' || card.stage === 'lost') {
    return (
      <Stack gap="xs">
        <Group gap="xs">
          <Badge variant="light" color={STAGE_COLOR[card.stage]}>
            {t(`stages.${card.stage}`)}
          </Badge>
          {card.lostReason !== null && <Text size="sm">{t(`lostReasons.${card.lostReason}`)}</Text>}
          {!erased && card.lostReason !== 'merged' && (
            <Button size="compact-sm" variant="default" onClick={() => setReopening(true)}>
              {t('drawer.reopen.button')}
            </Button>
          )}
        </Group>
        {card.lostComment !== null && (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {card.lostComment}
          </Text>
        )}
        {reopening && <ReopenDialog card={card} onClose={() => setReopening(false)} />}
      </Stack>
    );
  }

  return (
    <Stack gap="xs">
      {bookedWithoutBooking(card) && (
        <Alert color="orange">{t('drawer.bookedWithoutBooking')}</Alert>
      )}
      <Group align="flex-end" wrap="nowrap">
        <NativeSelect
          style={{ flexGrow: 1 }}
          label={t('drawer.stage')}
          data={DEAL_STAGES.map((value) => ({ value, label: t(`stages.${value}`) }))}
          value={card.stage}
          disabled={update.isPending}
          onChange={(event) => {
            const stage = DEAL_STAGES.find((value) => value === event.currentTarget.value);
            if (stage !== undefined) choose(stage);
          }}
        />
        <Button variant="default" color="red" onClick={() => setLosing(true)}>
          {t('drawer.lost.button')}
        </Button>
      </Group>
      {update.error && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
      {asked !== undefined && (
        <StageDialog card={card} stage={asked} onClose={() => setAsked(undefined)} />
      )}
      {losing && (
        <DealLostDialog
          title={t('drawer.lost.title')}
          submit={t('drawer.lost.submit')}
          noComment={erased}
          confirmPaid={needsTick}
          pending={lose.isPending}
          error={lose.error}
          onClose={() => {
            lose.reset();
            setLosing(false);
          }}
          onSubmit={(choice) =>
            lose.mutate(
              { ...choice, ...(needsTick ? { confirmPaid: true } : {}) },
              { onSuccess: () => setLosing(false) },
            )
          }
        />
      )}
    </Stack>
  );
}

/**
 * Who holds the deal. Taking a manager off warns when the conversation of the deal is theirs: the
 * job would give the deal back to whoever holds the conversation (section 5.5).
 */
function AssigneeControl({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const assignees = useAssignees();
  const conversation = useConversation(card.conversationId);
  const [warning, setWarning] = useState(false);
  const holder = conversation.data?.assignedManager ?? null;
  const people = assignees.data?.managers ?? [];
  const current = card.assignedManager;
  const options = [
    { value: '', label: t('drawer.assignee.nobody') },
    ...people.map((person) => ({ value: person.id, label: person.name })),
    // The holder may have been switched off since: still named here.
    ...(current !== null && !people.some((person) => person.id === current.id)
      ? [{ value: current.id, label: current.name }]
      : []),
  ];

  return (
    <Stack gap="xs">
      <NativeSelect
        label={t('drawer.assignee.label')}
        data={options}
        value={current?.id ?? ''}
        disabled={update.isPending}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === '' && holder !== null) setWarning(true);
          else update.mutate({ assignedManagerId: value === '' ? null : value });
        }}
      />
      {update.error && !warning && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
      {warning && holder !== null && (
        <Modal opened onClose={() => setWarning(false)} title={t('drawer.assignee.offTitle')}>
          <Stack>
            <Text size="sm">{t('drawer.assignee.offWarning', { name: holder.name })}</Text>
            {update.error && (
              <Alert color="red" role="alert">
                {dealErrorMessage(update.error, t, common)}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setWarning(false)}>
                {t('drawer.assignee.cancel')}
              </Button>
              <Button
                loading={update.isPending}
                onClick={() =>
                  update.mutate({ assignedManagerId: null }, { onSuccess: () => setWarning(false) })
                }
              >
                {t('drawer.assignee.off')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}

/**
 * The head of the card of a deal: its stage and who holds it, side by side (stage 9, part 2). The
 * trip and the payment are a tab of the card of their own (DealDetailsForm).
 */
export function DealControls({ card }: { card: DealCard }) {
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="xs">
      <StageControl card={card} />
      <AssigneeControl card={card} />
    </SimpleGrid>
  );
}
