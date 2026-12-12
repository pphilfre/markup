"use client";

export function SetupSteps({ labels, step, onChange, allowJump = false }: {
  labels: string[]; step: number; onChange: (step: number) => void; allowJump?: boolean;
}) {
  return <nav className="setup-steps" aria-label="Setup progress">
    {labels.map((label, index) => <button key={label} type="button"
      aria-current={index === step ? "step" : undefined}
      disabled={!allowJump && index > step} onClick={() => onChange(index)}>
      <span aria-hidden>{index < step ? "✓" : index + 1}</span>{label}
    </button>)}
  </nav>;
}
