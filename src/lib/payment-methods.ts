export const paymentMethods = [
  { value: "cash", label: "Cash" },
  { value: "whish", label: "Whish Money" },
] as const;

export type PaymentMethod = (typeof paymentMethods)[number]["value"];

export function paymentMethodLabel(value: string) {
  const method = paymentMethods.find((option) => option.value === value);
  if (method) return method.label;
  const label = value.replaceAll("_", " ").trim();
  return label ? label[0].toUpperCase() + label.slice(1) : "Other";
}
