// Legal (owner, 19 Nov 2026: "add Legal Modal instead of many, inside that add the pages"): Account's one Legal row
// opens this sheet, with every legal page in one list, each opening on heyorbit.in (web/src/app/(legal)) with the ↗ an
// outside link has. A new page is a new line in PAGES.
import { Row, Rows } from '../account/kit';
import type { IconName } from '../icons';
import { openLink } from '../openLink';
import { Sheet } from '../rows';

const WWW = 'https://heyorbit.in';
const PAGES: { label: string; path: string; icon: IconName }[] = [
  { label: 'Terms of service', path: '/terms', icon: 'terms' },
  { label: 'Privacy policy', path: '/privacy', icon: 'privacy' },
];

export default function Legal() {
  return (
    <Sheet title="Legal">
      <Rows flush>
        {PAGES.map((p) => (
          <Row key={p.path} icon={p.icon} label={p.label} external onPress={() => openLink(`${WWW}${p.path}`)} />
        ))}
      </Rows>
    </Sheet>
  );
}
