import type { CustomerCard } from '@amin/contracts';
import { Alert, Stack, Switch } from '@mantine/core';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useUpdateCustomer } from './use-customer.js';

/**
 * «AI не отвечает этому клиенту» (stage 10, part 20; the agency's task 5: its regular customers):
 * any manager sets it and clears it, at once, by one request; the card that comes back shows it.
 */
export function CustomerAiOffSwitch({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateCustomer(card.customer.id);
  return (
    <Stack gap="xs">
      <Switch
        label={t('customer.aiOff.label')}
        description={t('customer.aiOff.hint')}
        checked={card.aiOff}
        disabled={update.isPending}
        onChange={(event) => update.mutate({ aiOff: event.currentTarget.checked })}
      />
      {update.error && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
    </Stack>
  );
}
