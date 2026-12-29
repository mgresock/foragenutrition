interface ForageLogoProps {
  size?: number;
  variant?: "mark" | "full" | "wordmark";
  className?: string;
}

export function ForageLogo({size=32,variant="full",className=""}: ForageLogoProps) {
  return <span className={"forage-brand inline-flex items-center "+className} style={{fontSize:size*1.13}}>
    {variant!=="wordmark" && <svg width={size} height={size} viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
      <path d="M3 17C3 7 9 2 19 2h15c-1 9-7 15-17 15H3Z"/>
      <path d="M3 34V20h23c-2 6-6 9-13 9H9l-2 5Z"/>
    </svg>}
    {variant!=="mark" && <span>Forage</span>}
  </span>;
}
