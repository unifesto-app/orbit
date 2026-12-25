import { useRef, useState } from "react";
import { amountsHidden } from "../../../amounts";

const LOOK = 700; // ms before a press after the reveal counts: a double-click, or a held Enter, isn't a look at the amount

/** With amounts hidden, the first press on a money button only shows this row's (and is read out); the next one, after a
 * moment to read it, goes through. `show`: whether they're shown. `seen()`: whether this press may go on. */
export function useReveal() {
  const [show, setShow] = useState(false);
  const at = useRef(0);
  const seen = () => {
    if (!show && amountsHidden()) {
      at.current = Date.now();
      setShow(true);
      return false;
    }
    return Date.now() - at.current >= LOOK;
  };
  return { show, seen };
}
