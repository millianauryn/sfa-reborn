// Material Symbols icon wrapper — matches the Stitch design's icon font.
// Usage: <Icon name="space_dashboard" size={18} fill className="text-electric-lime" />
interface IconProps {
  name: string;
  size?: number;
  fill?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Icon({ name, size = 18, fill = false, className = '', ariaLabel }: IconProps) {
  return (
    <span
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={`material-symbols-outlined ${className}`}
      style={{
        fontSize: size,
        ...(fill ? { fontVariationSettings: "'FILL' 1" } : {}),
      }}
    >
      {name}
    </span>
  );
}

export default Icon;
