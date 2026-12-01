/** Code ISIN dans un texte : deux lettres, neuf caractères, un chiffre de contrôle. */
export const ISIN_PATTERN = /\b[A-Z]{2}[A-Z0-9]{9}[0-9]\b/;
