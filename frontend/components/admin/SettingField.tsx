"use client";

export function SettingField({
  id,
  label,
  description,
  value,
  min,
  max,
  step = 1,
  unit,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="adm-setting-field">
      <div className="adm-setting-copy">
        <label htmlFor={id}>{label}</label>
        <p>{description}</p>
      </div>
      <div className="adm-setting-control">
        <input
          type="range"
          aria-label={label + " slider"}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <div className="adm-number-wrap">
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(Number(event.target.value))}
          />
          <span>{unit}</span>
        </div>
      </div>
    </div>
  );
}
