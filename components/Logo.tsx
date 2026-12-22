/** Assinatura "Gabriella Marcondes", tirada do catálogo dela. Defina a largura em className. */
export default function Logo({ name, className = "" }: { name: string; className?: string }) {
  return <span role="img" aria-label={name} className={`logo ${className}`} />;
}
