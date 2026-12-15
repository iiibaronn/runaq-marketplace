export const asciiDigits = value => String(value ?? '').replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16));
export function localPhone(value) {
  const digits=asciiDigits(value).replace(/[^0-9]/g,'');
  return digits.replace(/^00218|^218|^0/,'');
}
export const validLocalPhone = value => /^9\d{8}$/.test(value);

export function formatLocalPhone(value) {
  return [value.slice(0,2),value.slice(2,5),value.slice(5,7),value.slice(7,9)].filter(Boolean).join(' ');
}
