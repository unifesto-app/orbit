// The widgets on Android; what this file is, made.ts says.
import { createWidget } from 'expo-widgets';

import { ticketLayout, type TicketProps, ticketShort, ticketWide, type WeekProps, weekLayout } from './layouts.android';
import { look } from './look';

export const tickets = [
  createWidget<TicketProps>('NextTicket', ticketLayout, { look }),
  createWidget<TicketProps>('NextTicketWide', ticketWide, { look }),
  createWidget<TicketProps>('NextTicketShort', ticketShort, { look }),
];
export const lock = null;
export const live = null;
export const week = createWidget<WeekProps>('NearWeek', weekLayout, { look });
