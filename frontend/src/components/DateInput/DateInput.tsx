import { useEffect, useState } from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { ptBR } from "date-fns/locale";
import { Input } from "@/components/Input/Input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/Popover/Popover";
import { today } from "@/lib/clinic";
import {
  dateToIso,
  isoToBrDate,
  isoToLocalDate,
  isValidTime24,
  maskBrDate,
  maskTime24,
  parseBrDateToIso,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import styles from "./DateInput.module.scss";

export interface DateInputProps {
  id?: string | undefined;
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  inputClassName?: string | undefined;
  "aria-label"?: string | undefined;
}

/**
 * Controlled date input that always displays and accepts Brazilian `DD/MM/AAAA`
 * while keeping ISO `YYYY-MM-DD` in React state and API payloads.
 */
export function DateInput({
  id,
  value,
  onChange,
  placeholder = "dd/mm/aaaa",
  required = false,
  disabled = false,
  className,
  inputClassName,
  "aria-label": ariaLabel,
}: DateInputProps) {
  const [text, setText] = useState(() => isoToBrDate(value));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setText(isoToBrDate(value));
  }, [value]);

  const selectedDate = isoToLocalDate(value);
  const currentYear = new Date().getFullYear();

  function handleTextChange(raw: string) {
    const masked = maskBrDate(raw);
    setText(masked);

    if (masked === "") {
      if (value !== "") onChange("");
      return;
    }

    if (masked.length === 10) {
      const iso = parseBrDateToIso(masked);
      if (iso) {
        onChange(iso);
      }
    }
  }

  function handleBlur() {
    if (text.trim() === "") {
      if (value !== "") onChange("");
      return;
    }
    const iso = parseBrDateToIso(text);
    if (iso) {
      setText(isoToBrDate(iso));
      if (iso !== value) onChange(iso);
    } else {
      // Restore last valid ISO value
      setText(isoToBrDate(value));
    }
  }

  return (
    <div className={cn(styles.wrapper, className)}>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-label={ariaLabel}
        value={text}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        className={cn(styles.textInput, inputClassName)}
      />

      <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={styles.calendarBtn}
            aria-label="Abrir calendário"
            title="Selecionar data no calendário"
          >
            <CalendarIcon className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className={styles.popoverContent}>
          <DayPicker
            mode="single"
            locale={ptBR}
            selected={selectedDate}
            defaultMonth={selectedDate ?? new Date()}
            captionLayout="dropdown"
            startMonth={new Date(1900, 0)}
            endMonth={new Date(currentYear + 10, 11)}
            onSelect={(day) => {
              if (!day) return;
              const iso = dateToIso(day);
              setText(isoToBrDate(iso));
              onChange(iso);
              setOpen(false);
            }}
            classNames={{
              root: styles.dayPickerRoot ?? "",
              months: styles.months ?? "",
              month: styles.month ?? "",
              month_caption: styles.monthCaption ?? "",
              caption_label: styles.captionLabel ?? "",
              dropdowns: styles.dropdowns ?? "",
              dropdown_root: styles.dropdownRoot ?? "",
              dropdown: styles.dropdown ?? "",
              nav: styles.nav ?? "",
              button_previous: styles.navBtn ?? "",
              button_next: styles.navBtn ?? "",
              chevron: styles.chevron ?? "",
              month_grid: styles.monthGrid ?? "",
              weekdays: styles.weekdays ?? "",
              weekday: styles.weekday ?? "",
              weeks: styles.weeks ?? "",
              week: styles.week ?? "",
              day: styles.day ?? "",
              day_button: styles.dayBtn ?? "",
              selected: styles.daySelected ?? "",
              today: styles.dayToday ?? "",
              outside: styles.dayOutside ?? "",
              disabled: styles.dayDisabled ?? "",
            }}
          />
          <div className={styles.popoverFooter}>
            <button
              type="button"
              className={styles.footerBtn}
              onClick={() => {
                const t = today();
                setText(isoToBrDate(t));
                onChange(t);
                setOpen(false);
              }}
            >
              Hoje
            </button>
            {!required && (
              <button
                type="button"
                className={cn(styles.footerBtn, styles.footerBtnMuted)}
                onClick={() => {
                  setText("");
                  onChange("");
                  setOpen(false);
                }}
              >
                Limpar
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export interface DateTimeInputProps {
  id?: string | undefined;
  value: string;
  onChange: (isoDateTime: string) => void;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  "aria-label"?: string | undefined;
}

/**
 * Controlled date+time input displaying Brazilian `DD/MM/AAAA` + 24h `HH:mm`
 * while keeping ISO `YYYY-MM-DDTHH:mm` in state and API payloads.
 */
export function DateTimeInput({
  id,
  value,
  onChange,
  required = false,
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: DateTimeInputProps) {
  const [datePart = "", rawTimePart = ""] = value ? value.split(/[T ]/) : ["", ""];
  const normalizedTime = rawTimePart.slice(0, 5);
  const [timeText, setTimeText] = useState(normalizedTime);

  useEffect(() => {
    setTimeText(normalizedTime);
  }, [normalizedTime]);

  function emit(nextDate: string, nextTime: string) {
    if (!nextDate) {
      onChange("");
      return;
    }
    const safeTime = isValidTime24(nextTime) ? nextTime : normalizedTime || "00:00";
    onChange(`${nextDate}T${safeTime}`);
  }

  return (
    <div className={cn(styles.dateTimeRow, className)}>
      <DateInput
        id={id}
        value={datePart}
        required={required}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel} (data)` : "Data"}
        onChange={(nextIsoDate) => emit(nextIsoDate, timeText)}
      />
      <Input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        placeholder="hh:mm"
        required={required}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel} (hora)` : "Hora"}
        value={timeText}
        onChange={(e) => {
          const masked = maskTime24(e.target.value);
          setTimeText(masked);
          if (masked.length === 5 && isValidTime24(masked)) {
            emit(datePart || today(), masked);
          }
        }}
        onBlur={() => {
          if (!isValidTime24(timeText)) {
            setTimeText(normalizedTime || "00:00");
          }
        }}
        className={styles.timeInput}
      />
    </div>
  );
}
