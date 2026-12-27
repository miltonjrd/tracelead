import type { Locator } from 'playwright';

/** Opens the app's `Select` and takes the option with this value, as `selectOption` does on a `<select>`. */
export async function choose(field: Locator, value: string): Promise<void> {
  await field.click();
  await field.page().locator(`[role="option"][data-option="${value}"]`).click();
}

/** The value the field holds, as `inputValue` on a `<select>`. */
export const chosen = (field: Locator) => field.getAttribute('data-value');
