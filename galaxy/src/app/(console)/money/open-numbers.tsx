import { type Num, Numbers } from "../board";
import styles from "./money.module.css";

// Numbers open on a Money page, over its lists, as the Dashboard's; one too wide for its column takes a line of its own.
export const OpenNumbers = ({ items }: { items: Num[] }) => (
  <div className={styles.open}>
    <Numbers items={items} />
  </div>
);
