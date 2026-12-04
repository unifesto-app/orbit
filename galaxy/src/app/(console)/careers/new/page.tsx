import type { Metadata } from "next";
import { Container, PageHeader, ui } from "../../../ui";
import { OpeningForm } from "../form";

// A new opening. It's saved as whatever Status says (Draft unless changed), then opens on its own page.
export const metadata: Metadata = { title: "New opening" };

export default function NewOpening() {
  return (
    <div className={ui.page}>
      <PageHeader title="New opening" />
      <Container title="Opening">
        <OpeningForm id={null} />
      </Container>
    </div>
  );
}
