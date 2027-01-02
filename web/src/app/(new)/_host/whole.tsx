/** A title or a paragraph whose short hyphened words stay whole: "year-end" never ends one line and starts the next. */
export const Whole = ({ text }: { text: string }) =>
  text.split(/(?<!\S)(\S{1,8}-\S{1,8})(?!\S)/).map((x, i) =>
    i % 2 ? (
      <span key={i} style={{ whiteSpace: "nowrap" }}>
        {x}
      </span>
    ) : (
      x
    ),
  );
