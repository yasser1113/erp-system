/**
 * MoneyInput — Shared numeric input component with:
 *   - Bidi fix: dir="ltr", unicode-bidi, font-variant-numeric
 *   - 2-decimal formatting on blur
 *   - Raw editable value on focus
 *   - Accepts both "." and "," as decimal separator
 *   - Converts Arabic-Indic digits to Western digits
 *
 * UI ONLY — No business logic changes.
 */

import { cn } from "@/lib/utils";
import { formatMoney2, parseNumeric } from "@/lib/numericUtils";
import * as React from "react";

export interface MoneyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> {
  /** Numeric value (controlled) */
  value: number | string | null | undefined;
  /** Called with the parsed numeric value on every change */
  onChange: (value: number) => void;
  /** Called with the raw string on every keystroke (optional, for fraction inputs etc.) */
  onRawChange?: (raw: string) => void;
  /** If true, show formatted value even while focused (not recommended for UX) */
  alwaysFormatted?: boolean;
  /** Placeholder text */
  placeholder?: string;
  className?: string;
  /** Optional ref for direct DOM access (e.g., Tab navigation) */
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function MoneyInput({
  value,
  onChange,
  onRawChange,
  alwaysFormatted = false,
  placeholder = "0.00",
  className,
  onFocus,
  onBlur,
  inputRef,
  ...props
}: MoneyInputProps) {
  // Internal display string — raw while focused, formatted on blur
  const [displayValue, setDisplayValue] = React.useState<string>(() => {
    if (value === null || value === undefined || value === "") return "";
    const n = typeof value === "string" ? parseNumeric(value) : Number(value);
    return isNaN(n) ? "" : formatMoney2(n);
  });

  const [isFocused, setIsFocused] = React.useState(false);

  // Sync external value changes when not focused
  React.useEffect(() => {
    if (!isFocused) {
      if (value === null || value === undefined || value === "") {
        setDisplayValue("");
      } else {
        const n = typeof value === "string" ? parseNumeric(String(value)) : Number(value);
        setDisplayValue(isNaN(n) ? "" : formatMoney2(n));
      }
    }
  }, [value, isFocused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    // Show raw numeric value for easy editing
    if (value !== null && value !== undefined && value !== "") {
      const n = typeof value === "string" ? parseNumeric(String(value)) : Number(value);
      if (!isNaN(n) && n !== 0) {
        setDisplayValue(String(n));
      }
    }
    // Select all text for easy replacement
    e.target.select();
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    const raw = e.target.value;
    const n = parseNumeric(raw);
    if (!isNaN(n)) {
      setDisplayValue(formatMoney2(n));
      onChange(n);
    } else if (raw === "" || raw === "-") {
      setDisplayValue("");
      onChange(0);
    } else {
      // Invalid input — revert to last valid formatted value
      const lastValid = typeof value === "string" ? parseNumeric(value) : Number(value);
      setDisplayValue(isNaN(lastValid) ? "" : formatMoney2(lastValid));
    }
    onBlur?.(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDisplayValue(raw);
    onRawChange?.(raw);
    // Parse and emit numeric value on every keystroke
    const n = parseNumeric(raw);
    if (!isNaN(n)) {
      onChange(n);
    }
  };

  return (
    <input
      {...props}
      ref={inputRef as React.RefObject<HTMLInputElement>}
      type="text"
      inputMode="decimal"
      lang="en"
      dir="ltr"
      data-slot="money-input"
      value={displayValue}
      placeholder={placeholder}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={cn(
        // Base Input styles (mirrors shadcn Input)
        "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
        // Numeric-specific: right-align, tabular digits, LTR bidi
        "text-right font-variant-numeric tabular-nums",
        className
      )}
      style={{
        direction: "ltr",
        unicodeBidi: "plaintext",
        fontVariantNumeric: "tabular-nums",
        textAlign: "right",
        ...props.style,
      }}
    />
  );
}
