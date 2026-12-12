// Horizontal progress indicator for the claim filing wizard.

export default function Stepper({ steps, current }) {
  return (
    <ol className="stepper" aria-label="Progress">
      {steps.map((label, index) => (
        <li
          key={label}
          className={
            'stepper-step' +
            (index < current ? ' done' : '') +
            (index === current ? ' active' : '')
          }
          aria-current={index === current ? 'step' : undefined}
        >
          <span className="stepper-dot">{index < current ? '✓' : index + 1}</span>
          <span className="stepper-label">{label}</span>
        </li>
      ))}
    </ol>
  )
}
