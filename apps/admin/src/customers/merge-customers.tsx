import {
  CUSTOMER_MERGE_WORD,
  CUSTOMER_TAGS_MAX,
  type CustomerMergePreview,
  CustomerMergeErrorCode,
  CUSTOMER_MERGE_REFUSALS,
  type DealStage,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  List,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useMergeCandidates, useMergeCustomers, useMergePreview } from './use-merge.js';

type Party = CustomerMergePreview['survivor'];

/** The stages of a deal with a term of payment: the one that closes loses it (part 9). */
const BOOKED_ON: readonly DealStage[] = ['booked', 'paid', 'in_trip'];

/** The text for a refused merge, by the API's code. */
function mergeError(error: unknown, t: TFunction<'deals'>, common: TFunction): string {
  const refusal = CUSTOMER_MERGE_REFUSALS.find((name) =>
    isApiRequestError(error, CustomerMergeErrorCode[name]),
  );
  return refusal === undefined
    ? errorMessage(error, common)
    : t(`customer.merge.refusals.${refusal}`, { max: CUSTOMER_TAGS_MAX });
}

function PartyCard({ party, heading }: { party: Party; heading: string }) {
  const { t, common } = useDealsTranslation();
  const { customer } = party;
  const title = customerTitle(customer, common);
  return (
    <Paper withBorder p="sm">
      <Stack gap={4}>
        <Text size="xs" c="dimmed">
          {heading}
        </Text>
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {title}
        </Text>
        {customer.phone !== null && title !== formatPhoneNumber(customer.phone) && (
          <Text size="sm">{formatPhoneNumber(customer.phone)}</Text>
        )}
        <Group gap={4}>
          {party.channels.map((channel) => (
            <Badge key={channel} variant="light" color="gray">
              {common(`conversations.channels.${channel}`)}
            </Badge>
          ))}
        </Group>
        <Text size="xs" c="dimmed">
          {t('customer.merge.has', {
            conversations: party.conversations,
            leads: party.leads,
            deals: party.deals,
          })}
        </Text>
      </Stack>
    </Paper>
  );
}

/** What the merge will do, in words, and the confirmation of it. */
function Confirm({
  preview,
  otherId,
  survivorId,
  onDone,
}: {
  preview: CustomerMergePreview;
  otherId: string;
  survivorId: string;
  onDone: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const merge = useMergeCustomers(survivorId);
  const [typed, setTyped] = useState('');
  const confirmed = typed.trim().toLowerCase() === CUSTOMER_MERGE_WORD;
  const { other, refusal, openDeals } = preview;
  return (
    <Stack
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) merge.mutate({ otherId, confirm: typed }, { onSuccess: onDone });
      }}
    >
      <Group grow align="stretch">
        <PartyCard party={preview.survivor} heading={t('customer.merge.stays')} />
        <PartyCard party={other} heading={t('customer.merge.goes')} />
      </Group>
      {refusal !== null ? (
        <Alert color="orange" role="alert">
          {t(`customer.merge.refusals.${refusal}`, { max: CUSTOMER_TAGS_MAX })}
        </Alert>
      ) : (
        <>
          <List size="sm" spacing={4}>
            <List.Item>{t('customer.merge.moves')}</List.Item>
            <List.Item>
              {t('customer.merge.counts', {
                conversations: other.conversations,
                leads: other.leads,
                deals: other.deals,
                notes: other.notes,
                tags: other.tags,
              })}
            </List.Item>
            <List.Item>{t('customer.merge.fills')}</List.Item>
            {openDeals !== null && (
              <List.Item>
                {t('customer.merge.openDeals', {
                  kept: t(`stages.${openDeals.keptStage}`),
                  closed: t(`stages.${openDeals.closedStage}`),
                })}
              </List.Item>
            )}
            {openDeals !== null && BOOKED_ON.includes(openDeals.closedStage) && (
              <List.Item>
                {t('customer.merge.closedBooked', {
                  closed: t(`stages.${openDeals.closedStage}`),
                })}
              </List.Item>
            )}
            {preview.notCustomerDropped === true && (
              <List.Item>{t('customer.merge.notCustomerDropped')}</List.Item>
            )}
            <List.Item>
              <Text fw={600} span size="sm">
                {t('customer.merge.final')}
              </Text>
            </List.Item>
          </List>
          <TextInput
            label={t('customer.merge.wordLabel', { word: CUSTOMER_MERGE_WORD })}
            value={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
            data-autofocus
          />
          {merge.error && (
            <Alert color="red" role="alert">
              {mergeError(merge.error, t, common)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button type="submit" color="red" disabled={!confirmed} loading={merge.isPending}>
              {t('customer.merge.submit')}
            </Button>
          </Group>
        </>
      )}
    </Stack>
  );
}

/**
 * «Объединить с другим клиентом» (stage 8, part 9; the spec of the CRM, section 11.3): find the
 * other record, see what will happen on the real numbers, type the word. It cannot be undone, so
 * the window closes only by its own button, and nothing is sent before the word.
 */
export function MergeCustomersDialog({
  survivorId,
  onClose,
  onMerged,
}: {
  survivorId: string;
  onClose: () => void;
  onMerged: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string>();
  const candidates = useMergeCandidates(survivorId, query);
  const preview = useMergePreview(survivorId, chosen);
  return (
    <Modal
      opened
      onClose={onClose}
      title={t('customer.merge.title')}
      closeOnClickOutside={false}
      size="lg"
    >
      {chosen === undefined ? (
        <Stack>
          <Text size="sm">{t('customer.merge.intro')}</Text>
          <TextInput
            label={t('customer.merge.search')}
            description={t('customer.merge.searchHint')}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            data-autofocus
          />
          {candidates.isError && (
            <Alert color="red" role="alert">
              {errorMessage(candidates.error, common)}
            </Alert>
          )}
          {candidates.data?.items.length === 0 && (
            <Text c="dimmed" size="sm">
              {t('customer.merge.nothingFound')}
            </Text>
          )}
          {candidates.data?.items.map(({ customer, channels }) => {
            const title = customerTitle(customer, common);
            return (
              <Button
                key={customer.id}
                variant="default"
                justify="flex-start"
                fullWidth
                h="auto"
                py={6}
                styles={{
                  label: { whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'start' },
                }}
                onClick={() => setChosen(customer.id)}
              >
                {`${title}${customer.phone === null || title === formatPhoneNumber(customer.phone) ? '' : `, ${formatPhoneNumber(customer.phone)}`} · ${channels.map((channel) => common(`conversations.channels.${channel}`)).join(', ')}`}
              </Button>
            );
          })}
        </Stack>
      ) : (
        <Stack>
          {preview.isError && (
            <Alert color="red" role="alert">
              {errorMessage(preview.error, common)}
            </Alert>
          )}
          {preview.isPending && (
            <Center py="md">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )}
          {preview.data !== undefined && (
            <Confirm
              preview={preview.data}
              otherId={chosen}
              survivorId={survivorId}
              onDone={() => {
                onMerged();
                onClose();
              }}
            />
          )}
          <Group>
            <Button variant="subtle" size="compact-sm" onClick={() => setChosen(undefined)}>
              {t('customer.merge.chooseAnother')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
