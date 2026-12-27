import { TicketLink } from "@orbit/contract";

/** A claim link as the API makes it: 32 URL-safe characters, so nothing else ever reaches a path or a body. */
export const isLink = (link: unknown): link is string => TicketLink.safeParse({ link }).success;
