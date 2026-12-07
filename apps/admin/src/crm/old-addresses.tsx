import { Navigate, useLocation, useParams } from 'react-router';
import {
  type CardTab,
  fromCustomersSearch,
  fromDealsSearch,
  fromLeadsSearch,
} from './crm-address.js';

/*
 * The addresses of the sections the CRM page replaced (stage 10, part 62; task 11, item 6) open it
 * with the tab, the filters and the card they meant: links in the notices and the bookmarks of the
 * managers keep working.
 */

function to(params: URLSearchParams) {
  const search = params.toString();
  return search === '' ? '/' : `/?${search}`;
}

/** `/deals?…&deal=&tab=`: «Все в работе» or «Завершённые» with the same filters and the card. */
export function OldDeals() {
  const { search } = useLocation();
  return <Navigate replace to={to(fromDealsSearch(new URLSearchParams(search)))} />;
}

/** `/customers?…`: «Все в работе», or «Завершённые» for the archive, with the same search. */
export function OldCustomers() {
  const { search } = useLocation();
  return <Navigate replace to={to(fromCustomersSearch(new URLSearchParams(search)))} />;
}

/** The tabs of the old page of a customer (`?ctab=`) in the card. */
const CUSTOMER_TABS: Record<string, CardTab> = {
  conversations: 'chat',
  deals: 'history',
  notes: 'notes',
  history: 'history',
};

/** `/customers/:id`: the card of the customer; a deal it named (`?deal=`) is the customer's. */
export function OldCustomer() {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const old = new URLSearchParams(search);
  const params = new URLSearchParams({ customer: id });
  const tab = CUSTOMER_TABS[old.get('ctab') ?? ''];
  if (tab !== undefined && tab !== 'chat') params.set('card', tab);
  return <Navigate replace to={to(params)} />;
}

/** `/leads?…`: «Все в работе» with the search and the status of a lead. */
export function OldLeads() {
  const { search } = useLocation();
  return <Navigate replace to={to(fromLeadsSearch(new URLSearchParams(search)))} />;
}

/** `/leads/:id`: the lead in the card of its customer (the page reads the lead to find them). */
export function OldLead() {
  const { id = '' } = useParams();
  return <Navigate replace to={to(new URLSearchParams({ lead: id, card: 'tour' }))} />;
}
