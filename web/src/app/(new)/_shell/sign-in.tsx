"use client";

import { MeLink } from "../../(home)/me-link";

/** The navbar's last link, in a slot that keeps one width. S9 puts the person's circle in it. */
export const SignIn = ({ className }: { className: string }) => <MeLink className={className} />;
