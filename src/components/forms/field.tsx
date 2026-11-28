type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  errors?: string[];
};

export function Field({ label, name, errors, ...props }: FieldProps) {
  const id = `f-${name}`;
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? errorId : undefined}
        className="mt-2 block h-12 w-full rounded-xs border border-beige bg-warm-white px-4 text-base text-ink outline-none transition-colors focus:border-wood aria-invalid:border-status-error"
        {...props}
      />
      {errors?.length ? (
        <p id={errorId} className="mt-2 text-sm text-status-error">
          {errors[0]}
        </p>
      ) : null}
    </div>
  );
}
