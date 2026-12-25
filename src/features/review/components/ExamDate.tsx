// "Tem prova marcada?": the day the reviews are planned up to.
import { useId, useState } from "react";
import { CalendarClock, X } from "lucide-react";
import { canBeExam, dayKey, daysToExam, examLabel } from "../exam";

interface Props {
  value: string | null;
  onChange: (value: string | null) => void;
}

export function ExamDate({ value, onChange }: Props) {
  const id = useId();
  const now = new Date();
  const [typed, setTyped] = useState(value ?? "");
  const days = value ? daysToExam(value, now) : null;
  const ahead = days !== null && days >= 0;
  // A finished year ("2020") that can't be the exam; half-typed ones ("0202") say nothing yet.
  const invalid = Number(typed.slice(0, 4)) >= 1000 && !canBeExam(typed, now) && typed !== value;

  return (
    <div className="mt-6 rounded-2xl bg-muted/50 px-4 py-3 text-left">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={id} className="flex flex-1 items-center gap-2 text-sm font-medium">
          <CalendarClock size={16} className="shrink-0 text-primary" />
          {ahead ? examLabel(days) : days !== null ? "A prova já passou" : "Tem prova marcada?"}
        </label>
        <span className="flex items-center gap-1">
          <input
            id={id}
            type="date"
            value={typed}
            min={dayKey(now)}
            aria-invalid={invalid}
            onChange={(event) => {
              const next = event.target.value;
              setTyped(next);
              if (canBeExam(next, now) && next !== value) onChange(next);
            }}
            className="min-h-10 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:ring-2 focus:ring-ring pointer-coarse:min-h-11 dark:[color-scheme:dark]"
          />
          {value && (
            <button
              type="button"
              onClick={() => {
                setTyped("");
                onChange(null);
              }}
              aria-label="Tirar a data da prova"
              title="Tirar a data da prova"
              className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <X size={15} />
            </button>
          )}
        </span>
      </div>
      <p className={`mt-1.5 text-xs ${invalid ? "text-destructive" : "text-muted-foreground"}`}>
        {invalid
          ? "Escolha um dia de hoje em diante."
          : ahead
            ? "As revisões se organizam para você ver tudo de novo nos últimos dias antes dela."
            : "Diga o dia e o Mindora distribui as revisões até lá."}
      </p>
    </div>
  );
}
