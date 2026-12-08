import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { StaffBooking } from "@orbit/contract";
import { me, read } from "../../../../api";
import { ui } from "../../../ui";
import { MoneyHeader } from "../tabs";
import { BookingSearch } from "./search";

// Money › Bookings and tickets (API: GET /galaxy/bookings, POST /galaxy/bookings/:id/cancel), for holders of Money;
// finding a person also needs People. Every search is written to the audit log.
// ponytail: no Resend ticket; Orbit sends no ticket email yet, add it here when one exists.
export const metadata: Metadata = { title: "Bookings and tickets" };

export default function Bookings() {
  return (
    <div className={ui.page}>
      <MoneyHeader current="bookings" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

// Nothing here without Bookings, as the API answers.
async function Body() {
  const r = await me();
  const pages = r.ok ? (r.data.staff?.pages ?? []) : [];
  if (!pages.includes("bookings")) notFound();
  const b = await read<StaffBooking[]>("/galaxy/bookings");
  const first = b.ok ? { person: "", event: "", bookings: b.data } : { person: "", event: "", error: b.error.message };
  return <BookingSearch people={pages.includes("users")} payments={pages.includes("payments")} first={first} />;
}
