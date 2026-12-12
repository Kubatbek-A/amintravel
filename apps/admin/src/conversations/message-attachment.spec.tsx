import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderUi } from '../test/render-ui.js';
import { MessageAttachment } from './message-item.js';

/** The files the AI sent (stage 6, part 5c; stage 10, part 99), as the manager sees them. */
describe('a file the AI sent at its address', () => {
  const linked = {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
    size: null,
    duration: null,
    status: 'linked' as const,
    extract: null,
  };

  it('shows a photo in place, and the PDF of a program as a link with its name', () => {
    renderUi(
      <>
        <MessageAttachment
          file={{
            ...linked,
            mimeType: 'image/jpeg',
            fileName: 'photo-1.jpg',
            sourceUrl: 'https://kompastour.com/h1.jpg',
          }}
        />
        <MessageAttachment
          file={{
            ...linked,
            mimeType: 'application/pdf',
            fileName: 'Великолепный век - программа.pdf',
            sourceUrl: 'https://amin.example/api/excursion-files/f1',
          }}
        />
      </>,
    );
    expect(screen.getByRole('img', { name: 'Фото отеля' })).toHaveAttribute(
      'src',
      'https://kompastour.com/h1.jpg',
    );
    expect(
      screen.getByRole('link', { name: 'Файл: Великолепный век - программа.pdf' }),
    ).toHaveAttribute('href', 'https://amin.example/api/excursion-files/f1');
  });
});
