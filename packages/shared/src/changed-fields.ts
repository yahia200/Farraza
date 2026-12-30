/**
 * The fields a form's Save sends: those whose value differs from what the form loaded or last
 * saved. A field left out means "leave it", so a colleague's change to it survives. It goes by the
 * form's own loaded values, not by the live ones, for the same reason as `planLogoSave`.
 *
 * Only the fields in `values` are compared, and one missing from `loaded` counts as changed. A
 * cleared field comes back as its empty value: "remove it", which is not the same as left out.
 */
export function changedFields<T extends object>(loaded: Readonly<Partial<NoInfer<T>>>, values: T): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(values) as (keyof T)[]) {
    if (values[key] !== loaded[key]) changed[key] = values[key];
  }
  return changed;
}
