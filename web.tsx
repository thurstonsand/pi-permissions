import { defineFacet, type Static, Translations } from "@earendil-works/pi-roam/v1";
import {
  type RequestFormProps,
  requestForm,
  useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { Fragment, type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import styles from "./roam/approval.module.css";
import { approval, messages } from "./roam/contract.ts";

type Input = Static<typeof approval.input>;
type Answer = Static<typeof approval.answer>;
type Choice = Answer["choice"];
const choices = ["allow", "session", "reject"] as const;

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  requestForm(self, approval, (props) => <Prompt key={props.request} {...props} />);
});

function Prompt({
  input,
  compact,
  canAnswer,
  pending,
  answer,
  draft,
  setDraft,
  mine,
  status,
}: RequestFormProps<Input, Answer>) {
  const phone = useNarrowViewport();
  const lines = phone ? 12 : compact ? 6 : 16;
  const { call, above, below } = useCallWindow();
  const group = useRef<HTMLFieldSetElement>(null);
  const [choice, select] = useState<Choice>(draft?.choice ?? "allow");
  const [editing, edit] = useState(false);
  const usedNote = useRef(!!draft);
  const [notes, setNotes] = useState({
    allow: draft && draft.choice !== "reject" ? draft.note : "",
    reject: draft?.choice === "reject" ? draft.note : "",
  });
  const labels = {
    allow: input.approveLabel,
    session: "Don’t ask again this session",
    reject: input.rejectLabel,
  };
  const disabled = !canAnswer || pending;
  const { detail, spans } = input;

  function noteFor(row: Choice) {
    return row === "reject" ? notes.reject : notes.allow;
  }
  function send(row: Choice, note = noteFor(row)) {
    if (!disabled) void answer({ choice: row, note: note.trim() });
  }
  function choose(row: Choice, open = false) {
    select(row);
    edit(open);
    if (open) usedNote.current = true;
    else group.current?.focus({ preventScroll: true });
  }
  function move(by: number) {
    choose(choices[(choices.indexOf(choice) + by + choices.length) % choices.length] as Choice);
  }
  function page(by: number) {
    const el = call.current;
    if (el) el.scrollTop += by * el.clientHeight;
  }
  function handleEscape() {
    if (editing) choose(choice);
    else send("reject", "");
  }
  function keyDown(event: KeyboardEvent) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing)
      return;
    const key = event.key;
    if (phone && key !== "Escape") return;
    if (key === "Escape") {
      if (!event.repeat) handleEscape();
    } else if (key === "Tab") {
      if (event.shiftKey && !editing) return;
      choose(choice, !event.shiftKey);
    } else if (key === "ArrowDown" || key === "ArrowUp") move(key === "ArrowDown" ? 1 : -1);
    else if (key === "Enter" && !event.shiftKey) {
      if (!event.repeat) send(choice);
    } else if (editing) return;
    else if (key.toLowerCase() === "f" || key.toLowerCase() === "b")
      page(key.toLowerCase() === "f" ? 1 : -1);
    else {
      const row = choices[Number(key) - 1];
      if (!row) return;
      if (usedNote.current) choose(row);
      else if (!event.repeat) send(row);
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <fieldset
      className={styles.prompt}
      aria-label={input.hookName}
      ref={group}
      disabled={disabled}
      tabIndex={phone || disabled ? -1 : 0}
      onKeyDown={keyDown}
    >
      <div className={styles.window}>
        <pre ref={call} style={{ maxHeight: `${lines}lh` }} tabIndex={-1}>
          {spans.map(({ start, end }, i) => (
            <Fragment key={start}>
              {detail.slice(spans[i - 1]?.end ?? 0, start)}
              <mark>{detail.slice(start, end)}</mark>
            </Fragment>
          ))}
          {detail.slice(spans.at(-1)?.end ?? 0)}
        </pre>
        {above || below ? (
          <small>
            ↑ {above} ↓ {below}
          </small>
        ) : null}
      </div>
      {status !== "open" ? (
        mine && (
          <div>
            {labels[mine.choice]} {mine.note}
          </div>
        )
      ) : (
        <>
          <div className={styles.rows}>
            {choices.map((row, i) => {
              const open = editing && choice === row;
              const label = labels[row];
              const note = noteFor(row);
              const title = (
                <>
                  {!phone && <kbd>{i + 1}</kbd>}
                  <span>
                    {label}
                    {open ? ", and" : !phone && note.trim() ? ", and…" : ""}
                  </span>
                </>
              );
              const sendButton = (
                <button
                  type="button"
                  className={styles.send}
                  tabIndex={-1}
                  aria-label={`Send ${label}`}
                  onClick={() => send(row)}
                >
                  {phone ? "↑" : "↵"}
                </button>
              );
              return (
                <div
                  key={row}
                  className={styles.row}
                  data-choice={row}
                  data-selected={phone ? open : choice === row}
                >
                  {open ? (
                    <div className={styles.label}>{title}</div>
                  ) : (
                    <button
                      type="button"
                      className={styles.label}
                      tabIndex={phone ? 0 : -1}
                      onClick={() => send(row)}
                    >
                      {title}
                    </button>
                  )}
                  {(!open || phone) && (
                    <button
                      type="button"
                      tabIndex={phone ? 0 : -1}
                      className={styles.note}
                      aria-label={open ? "Close note" : `Note for ${label}`}
                      onClick={() => choose(row, !open)}
                    >
                      {open ? (
                        "×"
                      ) : (
                        <svg
                          aria-hidden="true"
                          width="18"
                          height="18"
                          viewBox="0 0 20 20"
                          stroke="currentColor"
                          fill={note.trim() ? "currentColor" : "none"}
                          strokeLinejoin="round"
                        >
                          <path d="M2 3h16v11H9l-4 3v-3H2Z" />
                        </svg>
                      )}
                    </button>
                  )}
                  {open && (
                    <div className={styles.editor}>
                      <textarea
                        aria-label={`Note for ${label}`}
                        rows={1}
                        ref={focusNote}
                        value={note}
                        onChange={(event) => {
                          const text = event.currentTarget.value;
                          setNotes({ ...notes, [row === "reject" ? "reject" : "allow"]: text });
                          setDraft({ choice: row, note: text });
                        }}
                      />
                      {sendButton}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {!phone && (
            <div className={styles.legend}>
              <button type="button" tabIndex={-1} onClick={() => move(1)}>
                ↑↓ select
              </button>
              <button type="button" tabIndex={-1} onClick={() => page(below ? 1 : -1)}>
                f/b scroll
              </button>
              <button type="button" tabIndex={-1} onClick={() => send(choice)}>
                ↵ send
              </button>
              {!editing && (
                <button type="button" tabIndex={-1} onClick={() => choose(choice, true)}>
                  ⇥ note
                </button>
              )}
              <button type="button" tabIndex={-1} onClick={handleEscape}>
                esc {editing ? "close" : "abort"}
              </button>
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}

function focusNote(field: HTMLTextAreaElement | null) {
  field?.focus();
}

function useCallWindow() {
  const call = useRef<HTMLPreElement>(null);
  const [counts, setCounts] = useState([0, 0]);
  useLayoutEffect(() => {
    const element = call.current;
    if (!element) return;
    const height = parseFloat(getComputedStyle(element).lineHeight);
    function measure() {
      if (!element) return;
      setCounts([
        Math.round(element.scrollTop / height),
        Math.round((element.scrollHeight - element.clientHeight - element.scrollTop) / height),
      ]);
    }
    const observer = new ResizeObserver(() => {
      const mark = element.querySelector("mark");
      const top = mark
        ? mark.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop
        : 0;
      element.scrollTop = top >= element.clientHeight - 0.5 ? top - height : 0;
      measure();
    });
    observer.observe(element);
    element.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, []);
  return { call, above: counts[0], below: counts[1] };
}
