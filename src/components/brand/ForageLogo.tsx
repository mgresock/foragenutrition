interface ForageLogoProps {
  size?:number;
  variant?:"mark"|"full"|"wordmark";
  className?:string;
}

export function ForageLogo({size=32,variant="full",className=""}:ForageLogoProps) {
  return <span className={"inline-flex items-center gap-2 "+className}>
    {variant!=="wordmark" && <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" fill="#c1f56c">
      <path d="M3 17C3 7 9 2 19 2h15c-1 9-7 15-17 15H3Z"/>
      <path d="M3 34V20h23c-2 6-6 9-13 9H9l-2 5Z"/>
    </svg>}
    {variant!=="mark" && <span className="font-display font-black" style={{fontSize:size*.92,lineHeight:1,letterSpacing:"-.065em"}}>Forage</span>}
  </span>;
}
