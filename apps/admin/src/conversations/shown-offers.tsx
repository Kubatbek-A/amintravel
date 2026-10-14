import { Alert, Button, Center, Group, Loader, Modal, Paper, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { OfferDetailsView } from '../search/offer-details.js';
import { priceText } from '../search/search-text.js';
import { useShownOffers } from './use-conversations.js';

/** The offers the AI showed, by number, each with «Подробнее»; read when the dialog opens. */
function ShownOffersList({
  conversationId,
  onOpen,
}: {
  conversationId: string;
  onOpen: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  const shown = useShownOffers(conversationId);
  if (shown.data === undefined && !shown.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (shown.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(shown.error, t)}
        </Alert>
        <Button onClick={() => void shown.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  if (shown.data.offers.length === 0) return <Text>{t('conversations.shown.empty')}</Text>;
  return (
    <Stack gap="xs">
      {shown.data.offers.map(({ label, offer }) => (
        <Paper key={offer.id} withBorder p="xs" aria-label={label}>
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={0}>
              <Text size="sm" fw={600}>
                {`${label} — ${offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}`}
              </Text>
              <Text size="xs" c="dimmed">
                {t('conversations.shown.line', {
                  resort: offer.resort,
                  date: formatDay(offer.checkIn),
                  nights: offer.nights,
                  price: priceText(offer.price, offer.currency),
                })}
              </Text>
            </Stack>
            <Button size="compact-sm" variant="light" onClick={() => onOpen(offer.id)}>
              {t('conversations.shown.more')}
            </Button>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}

/**
 * «Предложения клиенту» (stage 4, part 7): the offers the AI showed the customer, under the numbers
 * the customer knows them by, and the card of each («Подробнее о туре»), in one dialog.
 */
export function ShownOffersButton({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [offerId, setOfferId] = useState<string>();
  const close = () => {
    setOpened(false);
    setOfferId(undefined);
  };
  return (
    <>
      <Button variant="default" onClick={() => setOpened(true)}>
        {t('conversations.shown.open')}
      </Button>
      <Modal
        opened={opened}
        onClose={close}
        title={offerId === undefined ? t('conversations.shown.title') : t('search.card.title')}
        size="xl"
      >
        {offerId === undefined ? (
          opened && <ShownOffersList conversationId={conversationId} onOpen={setOfferId} />
        ) : (
          <Stack>
            <Group>
              <Button size="compact-sm" variant="subtle" onClick={() => setOfferId(undefined)}>
                {t('conversations.shown.back')}
              </Button>
            </Group>
            <OfferDetailsView offerId={offerId} />
          </Stack>
        )}
      </Modal>
    </>
  );
}
