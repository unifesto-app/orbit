import Link from "next/link";
import { Icon } from "../icons";
import styles from "../shell.module.css";

// The plain frame's corner: Close home, on sign-in. Book and a ticket's page have their own frame now, (flow).
export function Corner() {
  return (
    <Link href="/" aria-label="Close" className={`button ${styles.close}`}>
      <Icon name="close" size={18} />
    </Link>
  );
}
