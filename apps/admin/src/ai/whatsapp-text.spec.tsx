import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { whatsAppPieces } from './whatsapp-text.js';

/** The marks of WhatsApp as the customer sees them (stage 10, part 100: the test chat). */
describe('a text with the marks of WhatsApp', () => {
  it('makes bold, italic and struck what WhatsApp makes so, the marks gone', () => {
    render(
      <p data-testid="text">
        {whatsAppPieces('*РАСПИСАНИЕ НА 2027* 🤩\n_Стамбул ➡️ Троя_ и ~старая цена~')}
      </p>,
    );
    expect(screen.getByText('РАСПИСАНИЕ НА 2027').tagName).toBe('STRONG');
    expect(screen.getByText('Стамбул ➡️ Троя').tagName).toBe('EM');
    expect(screen.getByText('старая цена').tagName).toBe('S');
    expect(screen.getByTestId('text').textContent).toBe(
      'РАСПИСАНИЕ НА 2027 🤩\nСтамбул ➡️ Троя и старая цена',
    );
  });

  it('leaves a mark inside a word, a star of a hotel and a mark with a space inside as they are', () => {
    const text = 'код a_b_c, отель 5* и * не жирный *';
    render(<p data-testid="text">{whatsAppPieces(text)}</p>);
    expect(screen.getByTestId('text').textContent).toBe(text);
    expect(screen.getByTestId('text').querySelector('strong, em, s')).toBeNull();
  });
});
