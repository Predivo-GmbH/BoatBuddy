export function isValidAnteile(anteile: number[]): boolean {
  return anteile.length > 0
    && anteile.every(anteil => Number.isFinite(anteil) && anteil >= 0 && anteil <= 100)
    // Include the 0.1 percentage-point boundary despite floating-point rounding.
    && Math.abs(anteile.reduce((sum, anteil) => sum + anteil, 0) - 100) <= 0.1 + 1e-9
}
