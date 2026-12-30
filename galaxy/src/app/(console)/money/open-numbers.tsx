import { type Num, Numbers } from "../board";
import styles from "./money.module.css";

// Numbers open on a Money page, over its lists, at the boards' 56.
export const OpenNumbers = ({ items }: { items: Num[] }) => (
  <div className={styles.open}>
    <Numbers size={56} items={items} />
  </div>
);
