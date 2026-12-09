import {
  ActionIcon,
  Badge,
  Button,
  createTheme,
  Drawer,
  Menu,
  Modal,
  NativeSelect,
  Paper,
  Select,
  Table,
  Tabs,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';

/**
 * The look of «Поиск туров» (stage 10, part 58 — the owner, 2026-12-07: «всё должно быть понятно,
 * читабельно, красиво»; the colours are the panel's own blue): one scale for the whole page — the
 * spaces, four levels of text (the name of a hotel, the head of a block, a value, a caption), the
 * colours of a price, a mark and a warning, the card and its parts. The components of the page take
 * them from here, not each its own; the theme's defaults of the other sections stay as they were
 * (this is kept in `theme.other.search` and read by the page only).
 */
export const SEARCH_LOOK = {
  space: { card: 'md', block: 'lg', line: 'xs', tight: 4 },
  text: {
    hotel: { fz: 'clamp(1.25rem, 1.1rem + 0.6vw, 1.625rem)', fw: 700, lh: 1.25 },
    card: { fz: 'lg', fw: 700, lh: 1.3 },
    block: { fz: 'md', fw: 700, lh: 1.35 },
    value: { fz: 'sm', fw: 500 },
    caption: { fz: 'xs', c: 'dimmed', fw: 500 },
    price: { fz: 'clamp(1.5rem, 1.3rem + 0.6vw, 1.875rem)', fw: 800, lh: 1.15 },
    cardPrice: { fz: 'xl', fw: 800, lh: 1.2 },
  },
  color: {
    price: 'var(--mantine-color-text)',
    priceSurface: 'var(--mantine-color-blue-light)',
    mark: 'orange.7',
    warning: 'orange.8',
    good: 'teal',
  },
  /**
   * A day of the calendar of the dates of the form (stage 10, part 74 — the owner: «если есть то
   * зеленым»; part 75: «там где нет мест но есть вылеты красить красным. а где мало мест желтым»;
   * part 77 — by the prices of the tours, as Tourvisor): a tour found — green, with few seats —
   * yellow; departures without a tour for the conditions — grey; no seats and no tour — red; the
   * prices of the month not known yet — a dashed frame. Filled, not the figures alone (the figures
   * of a weekend are red too); deeper when chosen.
   */
  departureDay: {
    priced: {
      free: {
        background: 'var(--mantine-color-green-light)',
        color: 'var(--mantine-color-green-light-color)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-green-filled)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    few: {
      free: {
        background: 'var(--mantine-color-yellow-2)',
        color: 'var(--mantine-color-dark-7)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-yellow-5)',
        color: 'var(--mantine-color-black)',
        border: 'none',
      },
    },
    empty: {
      free: {
        background: 'var(--mantine-color-gray-1)',
        color: 'var(--mantine-color-gray-6)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-gray-6)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    none: {
      free: {
        background: 'var(--mantine-color-red-light)',
        color: 'var(--mantine-color-red-light-color)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-red-filled)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    // A day whose price a supplier did not check (stage 10, part 79): as one not known yet.
    unchecked: {
      free: {
        background: 'transparent',
        color: 'var(--mantine-color-gray-7)',
        border: '1px dashed var(--mantine-color-gray-5)',
      },
      chosen: {
        background: 'var(--mantine-color-gray-5)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    pending: {
      free: {
        background: 'transparent',
        color: 'var(--mantine-color-gray-7)',
        border: '1px dashed var(--mantine-color-gray-5)',
      },
      chosen: {
        background: 'var(--mantine-color-gray-5)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
  },
  card: { radius: 'md', padding: { base: 'sm', sm: 'md' } },
  /** The photo of a card of the list: wide on a phone, beside the words from 576 px. */
  cardPhoto: { w: 240, h: 168, phoneH: 180 },
  headPhoto: { w: 132, h: 96 },
  galleryHeight: 'clamp(220px, 42vw, 420px)',
  thumbHeight: 56,
  descriptionHeight: 140,
  priceColumn: 300,
  stickyTop: 8,
  windowWidth: 'min(1180px, 100%)',
  /** A phone: one column, the window on the whole screen. */
  phone: '(max-width: 47.99em)',
  /** The window of a tour wide enough for the price in a column of its own. */
  wideWindow: '(min-width: 62em)',
} as const;

/**
 * The look of the panel (stage 9, part 2): sizes are set here once, so pages do not set them one by
 * one. `lg` is 1200 px and `xl` 1400 px of the window: the columns of a table that appear from those
 * widths (ui/data-table.tsx).
 */
export const theme = createTheme({
  primaryColor: 'blue',
  defaultRadius: 'md',
  breakpoints: { xs: '36em', sm: '48em', md: '62em', lg: '75em', xl: '87.5em' },
  other: { search: SEARCH_LOOK },
  headings: {
    sizes: {
      h1: { fontSize: '1.75rem', lineHeight: '1.3' },
      h2: { fontSize: '1.375rem', lineHeight: '1.3' },
      h3: { fontSize: '1.125rem', lineHeight: '1.35' },
      h4: { fontSize: '1rem', lineHeight: '1.4' },
    },
  },
  components: {
    Button: Button.extend({ defaultProps: { size: 'sm' } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle', color: 'gray' } }),
    TextInput: TextInput.extend({ defaultProps: { size: 'sm' } }),
    Textarea: Textarea.extend({ defaultProps: { size: 'sm' } }),
    NativeSelect: NativeSelect.extend({ defaultProps: { size: 'sm' } }),
    Select: Select.extend({ defaultProps: { size: 'sm' } }),
    // A badge in a narrow cell keeps its whole word instead of an ellipsis.
    Badge: Badge.extend({
      defaultProps: { radius: 'sm', tt: 'none', fw: 600 },
      styles: { root: { flexShrink: 0, maxWidth: 'none' }, label: { overflow: 'visible' } },
    }),
    Table: Table.extend({
      defaultProps: { verticalSpacing: 'xs', horizontalSpacing: 'sm', highlightOnHover: true },
    }),
    Tabs: Tabs.extend({ defaultProps: { keepMounted: false } }),
    Modal: Modal.extend({ defaultProps: { centered: true, radius: 'md', returnFocus: true } }),
    Drawer: Drawer.extend({ defaultProps: { returnFocus: true } }),
    Menu: Menu.extend({ defaultProps: { shadow: 'md', returnFocus: true } }),
    Paper: Paper.extend({ defaultProps: { radius: 'md' } }),
    Title: Title.extend({ defaultProps: { order: 2 } }),
    Tooltip: Tooltip.extend({ defaultProps: { openDelay: 300, withArrow: true } }),
  },
});
