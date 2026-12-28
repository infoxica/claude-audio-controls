import { useLayoutEffect, useRef, type CSSProperties, type SelectHTMLAttributes } from 'react';
import { ChevronDown, Gauge } from 'lucide-react';
import { rangeFill } from './range-fill';
import { createSpeedControl } from './speed-control';
import './speed-control.css';
import './settings-controls.css';

export function DefaultSpeed({ value, language, onChange }: {
  value: number; language: string; onChange: (rate: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const control = useRef<ReturnType<typeof createSpeedControl> | null>(null);
  const commit = useRef(onChange);
  useLayoutEffect(() => { commit.current = onChange; });
  useLayoutEffect(() => {
    const picker = createSpeedControl(language, value, {
      defaultSetting: true, commit: rate => commit.current(rate),
    });
    control.current = picker;
    container.current!.append(picker.root);
    return () => { picker.root.remove(); control.current = null; };
  }, [language]);
  useLayoutEffect(() => { control.current?.render(value); }, [value]);
  return <div className="default-speed release-ui">
    <Gauge aria-hidden="true" size={15} />
    <div ref={container} />
  </div>;
}

export function CompactSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className="compact-select"><select {...props} /><ChevronDown size={14} aria-hidden="true" /></span>;
}

export function VolumeRange({value, onChange, label}: {value: number; onChange: (value: number) => void; label: string}) {
  return <input className="filled-range" type="range" min="0" max="1" step="0.05"
    aria-label={label} aria-valuetext={Math.round(value * 100) + '%'} value={value}
    style={{'--range-fill': rangeFill(value, 0, 1)} as CSSProperties}
    onChange={event => onChange(event.currentTarget.valueAsNumber)} />;
}
