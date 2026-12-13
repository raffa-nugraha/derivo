/** Deterministic Tech Neo-Brutalism accent color palette for class chips and boxes. */

export interface ClassColorToken {
  hex: string
  name: string
  textHex: string
}

export const CLASS_COLOR_PALETTE: readonly ClassColorToken[] = [
  { hex: '#60A5FA', name: 'Sky Blue', textHex: '#09090B' },
  { hex: '#FACC15', name: 'Vibrant Yellow', textHex: '#09090B' },
  { hex: '#2DD4BF', name: 'Mint Teal', textHex: '#09090B' },
  { hex: '#FB7185', name: 'Soft Coral', textHex: '#09090B' },
  { hex: '#A78BFA', name: 'Electric Lavender', textHex: '#09090B' },
  { hex: '#FB923C', name: 'Bright Orange', textHex: '#09090B' },
  { hex: '#4ADE80', name: 'Neon Lime', textHex: '#09090B' },
  { hex: '#F472B6', name: 'Pop Pink', textHex: '#09090B' },
] as const

/** Return a deterministic flat high-contrast hex color for a given class index. */
export function getClassColor(classIndex: number): string {
  const safeIndex = ((classIndex % CLASS_COLOR_PALETTE.length) + CLASS_COLOR_PALETTE.length) % CLASS_COLOR_PALETTE.length
  return CLASS_COLOR_PALETTE[safeIndex].hex
}

/** Return full color metadata (background hex + ink text hex) for a given class index. */
export function getClassColorToken(classIndex: number): ClassColorToken {
  const safeIndex = ((classIndex % CLASS_COLOR_PALETTE.length) + CLASS_COLOR_PALETTE.length) % CLASS_COLOR_PALETTE.length
  return CLASS_COLOR_PALETTE[safeIndex]
}
