import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { StaffBookings } from "@orbit/contract";
import { me, read } from "../../../../api";
import { LoadingSections, SearchRoom, ui } from "../../../ui";
import styles from "../money.module.css";
import { MoneyHeader } from "../tabs";
import { BookingSearch } from "./search";

// Money › Bookings and tickets (API: GET /galaxy/bookings, POST /galaxy/bookings/:id/cancel), for holders of Money;
// finding a person also needs People. Every search is written to the audit log.
// ponytail: no Resend ticket; Orbit sends no ticket email yet, add it here when one exists.
export const metadata: Metadata = { title: "Bookings and tickets" };

export default function Bookings() {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <MoneyHeader
              current="bookings"
              right={
                <div className={styles.searches}>
                  <SearchRoom />
                  <SearchRoom />
                </div>
              }
            />
            <LoadingSections sections={[7]} rows={8} />
          </>
        }
      >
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
  const b = await read<StaffBookings>("/galaxy/bookings?page=1");
  const first = b.ok ? { person: "", event: "", found: b.data } : { person: "", event: "", error: b.error.message };
  return <BookingSearch people={pages.includes("users")} payments={pages.includes("payments")} first={first} />;
}
